/**
 * 黑暗动乱扩展 · 卫系四件（傀儡残躯 / 青铜卫 / 暗影卫 / 号卫）。
 *
 * ── 设定（`dark-turmoil-packs.ts` §九）────────────────────────────
 *
 *   卫系是**机关傀儡**（青铜 + 锈，和五套血肉是两套材质）。
 *
 *   「暗影驱动」：倒下之后留一具**傀儡残躯**。残躯不是尸体，是"没通电的机关"：
 *   三格内有暗影就吸干它、原地半血复活。所以卫系真正的杀法是
 *   **先清掉周围的暗影，再砸碎残躯**。
 *
 * ── 结构：**基底 + 加件**（作者 2026-12-13 定）────────────────────
 *
 *   作者：「不需要画不同的残躯，或者说**残躯就是基础基底**，
 *         3 种傀儡机关就是**在这个基底上根据自己的特点加东西**。」
 *
 *        傀儡残躯（基底：一副铜骨架 + 最小结构，**全露**）
 *          ├─ + 厚胸甲、宽肩、沉腿        → 青铜卫（盖住 90%）
 *          ├─ + 轻甲 + 暗影条            → 暗影卫（盖住 40%）
 *          └─ + 号角 + 稳下盘            → 号卫（盖住 60%）
 *
 * ⚠️ 这不是"三具各自散架的样子"，而是"**三具都从同一副骨架上长出来**"。
 *
 * ── 作者定的其余口径 ──────────────────────────────────────────────
 *
 *   · **可以移动**（不要画成"钉在地上"）
 *   · **四件同一个青铜色**（"不需要锈蚀程度不同，零件够显眼就行了"）
 *   · **不需要动效**
 *   · **站姿照标准人形**（同修士/铁甲骑士：stride 0.9，前腿朝 +x）
 *   · **暗影卫不要翅膀**，飞是直接复用 `paintVoidCloud`
 *   · 「号卫」的「号」= **号角**（射程 6 + 溅射 2 + 削弱号叫）
 *
 * ── 材质：青铜 ───────────────────────────────────────────────────
 *
 * `palette.ts` 的 `BRONZE`（锈蚀青铜 → 铜绿）：
 *
 *   body  #5c7a5c   铜绿（主色）
 *   dark  #2e4030   暗部
 *   light #8ea27a   亮部
 *   glow  #a8603a   **锈斑、关节处渗出的东西（橙红）**
 *
 * > `glow` 是橙红而不是暗紫——**卫系的"能量"是金属的热，不是暗影**。
 * > 暗影只出现在暗影卫外套的那几条暗影条上（那是外来的）。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { BRONZE, EDGE } from './palette.ts';
import { paintVoidCloud } from './cloud.ts';
import { paintShadowStrand } from './shadow-strand.ts';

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

function line(
  ctx: CanvasRenderingContext2D,
  x0: number, y0: number, x1: number, y1: number,
  color: string, lw: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.stroke();
}

/*
 * 人体坐标（照修士 `BODY` 抄一份，不 import —— 那个文件会拉进整条
 * `cultivation/*` 依赖链，导致 `angled-units.ts` 被复制成两份模块副本）。
 */
const BODY = {
  foot: 0.0,
  knee: -2.6,
  hip: -7.8,
  waist: -9.4,
  hemTop: -9.8,
  hemBot: -6.2,
  chest: -15.4,
  shoulderEdge: -15.5,
  shoulderBottom: -14.0,
  headY: -17.9,
  hipHalf: 2.2,
  footHalf: 3.2,
  headHalf: 1.6,
} as const;

/* ═════════════════════════════ 基底 ═════════════════════════════ */

/**
 * 画**基底**：一副铜骨架（脊柱 + 肋状铜管 + 球窝关节 + 空脸）。
 *
 * 这是四件共用的那部分。**三具机关都是在它上面加东西。**
 *
 * ── 为什么基底要"素" ────────────────────────────────────────────
 *
 * 作者说残躯就是基底，所以它**不是"散架的样子"**——
 * 它是最完整、最干净的一具，只是**没穿甲**。
 *
 * 而"没穿甲"这件事本身就是它的美术：**所有结构都露着**。
 *
 * @param armor 装甲覆盖率 0~1（0 = 全露 = 残躯；1 = 几乎全包 = 青铜卫）
 */
function paintBase(ctx: CanvasRenderingContext2D, armor: number): void {
  const off = 1 - armor;
  const stride = 0.9;

  /* ═══ ① 腿：标准站姿（前腿朝 +x，后腿撑住）═══ */
  /* 后腿（暗） */
  poly(ctx, [
    [-BODY.hipHalf, BODY.hip], [-0.4, BODY.hip],
    [-1.8 - stride, BODY.foot - 0.2], [-3.8 - stride, BODY.foot - 0.4],
  ], BRONZE.dark, EDGE, 0.5);
  /* 前腿（亮） */
  poly(ctx, [
    [0.4, BODY.hip], [BODY.hipHalf, BODY.hip],
    [3.6 + stride, BODY.foot], [1.4 + stride, BODY.foot],
  ], BRONZE.body, EDGE, 0.5);
  /* 脚：铜的、方的（机关不是靴子） */
  poly(ctx, [
    [-5.0, BODY.foot - 0.5], [-2.6, BODY.foot - 0.3],
    [-2.5, BODY.foot + 0.4], [-5.1, BODY.foot + 0.3],
  ], BRONZE.dark, EDGE, 0.45);
  poly(ctx, [
    [1.3, BODY.foot - 0.4], [5.2, BODY.foot - 0.2],
    [5.3, BODY.foot + 0.4], [1.2, BODY.foot + 0.35],
  ], BRONZE.body, EDGE, 0.45);

  /* ═══ ② 脊柱（**最显眼的结构**：关节是"机关"的核心信号）═══ */
  /*
   * 一串球窝关节从胯排到肩。装甲越少，这串越清楚。
   */
  for (let i = 0; i < 5; i += 1) {
    const y = BODY.hip - 0.6 - i * 1.65;
    ctx.beginPath();
    ctx.arc(0.3, y, 0.62, 0, Math.PI * 2);
    ctx.fillStyle = BRONZE.light;
    ctx.fill();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 0.34;
    ctx.stroke();
    /* 关节里的锈红（`BRONZE.glow`）—— 越往上是"通电"的 */
    ctx.beginPath();
    ctx.arc(0.3, y, 0.26, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(168,96,58,${0.55 + off * 0.3})`;
    ctx.fill();
  }

  /* ═══ ③ 肋状的铜管（横向三条，装甲越少露越多）═══ */
  for (let i = 0; i < 3; i += 1) {
    const y = BODY.chest + 2.4 + i * 1.9;
    const w = 2.5 - i * 0.25;
    ctx.beginPath();
    ctx.moveTo(-w, y);
    ctx.quadraticCurveTo(0.3, y + 0.7, w + 0.2, y - 0.1);
    ctx.strokeStyle = BRONZE.light;
    ctx.lineWidth = 0.85 - i * 0.12;
    ctx.stroke();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 0.3;
    ctx.stroke();
  }

  /* ═══ ④ 肩的球窝（两个大关节，最外露）═══ */
  for (const [sx, col] of [
    [-2.9, BRONZE.dark] as const,
    [3.3, BRONZE.body] as const,
  ]) {
    ctx.beginPath();
    ctx.arc(sx, BODY.chest + 0.6, 1.05, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 0.42;
    ctx.stroke();
    /* 窝心：锈红 */
    ctx.beginPath();
    ctx.arc(sx, BODY.chest + 0.6, 0.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(168,96,58,0.72)';
    ctx.fill();
  }

  /* ═══ ⑤ 手臂（细的铜臂，垂着）═══ */
  /* 左臂（远） */
  poly(ctx, [
    [-3.5, BODY.chest + 1.2], [-2.6, BODY.chest + 1.8],
    [-3.0, BODY.waist + 1.4], [-3.9, BODY.waist + 0.9],
  ], BRONZE.dark, EDGE, 0.45);
  /* 右臂（近，**朝右前方伸出一点点**——有朝向） */
  poly(ctx, [
    [4.0, BODY.chest + 1.3], [4.9, BODY.chest + 1.9],
    [5.5, BODY.waist + 2.0], [4.6, BODY.waist + 2.6],
  ], BRONZE.body, EDGE, 0.45);
  /* 右手的爪（三根铜指） */
  for (const [dx, dy] of [[0.3, -0.5], [0.55, 0.15], [0.35, 0.75]] as const) {
    line(ctx, 4.95 + dx, BODY.waist + 2.2 + dy, 5.65 + dx, BODY.waist + 2.4 + dy, BRONZE.dark, 0.42);
  }

  /* ═══ ⑥ 颈 + 头（**一个没有脸的铜面**）═══ */
  /* 颈关节 */
  ctx.beginPath();
  ctx.arc(0.5, BODY.chest - 0.4, 0.55, 0, Math.PI * 2);
  ctx.fillStyle = BRONZE.light;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.34;
  ctx.stroke();
  /* 头：六边形的铜面（比人窄、比人方——是"面具"不是"头"） */
  poly(ctx, [
    [-1.3, BODY.headY - 1.5], [1.5, BODY.headY - 1.5], [1.9, BODY.headY + 0.3],
    [1.0, BODY.headY + 1.8], [-0.9, BODY.headY + 1.8], [-1.6, BODY.headY + 0.4],
  ], BRONZE.body, EDGE, 0.5);
  /* 面罩的右侧暗面 */
  poly(ctx, [
    [0.5, BODY.headY - 1.3], [1.45, BODY.headY - 1.3],
    [1.8, BODY.headY + 0.3], [1.0, BODY.headY + 1.7], [0.5, BODY.headY + 1.7],
  ], BRONZE.dark);
  /*
   * **一条横缝**（不是眼睛，是面罩开的一条缝）。
   *
   * 光从缝里透出来（锈橙红）—— 这是"通电"的唯一证据。
   * 没通电时（残躯）这条缝是**熄的**（见 paintWreck）。
   */
  if (armor > 0.05) {
    ctx.beginPath();
    ctx.rect(0.35, BODY.headY + 0.0, 1.15, 0.34);
    ctx.fillStyle = 'rgba(200,110,60,0.85)';
    ctx.fill();
  } else {
    /* 没通电：缝是暗的 */
    ctx.beginPath();
    ctx.rect(0.35, BODY.headY + 0.0, 1.15, 0.34);
    ctx.fillStyle = 'rgba(40,52,40,0.9)';
    ctx.fill();
  }
  /* 面罩的横向铆钉（两粒，让它读成"金属件"） */
  for (const [rx, ry] of [[-1.0, BODY.headY - 0.9], [1.5, BODY.headY + 1.1]] as const) {
    ctx.beginPath();
    ctx.arc(rx, ry, 0.24, 0, Math.PI * 2);
    ctx.fillStyle = BRONZE.light;
    ctx.fill();
  }
}

/* ═════════════════════════════ 傀儡残躯 ═════════════════════════════ */

/**
 * 傀儡残躯：**基底本身**（30 血 / 甲 4 / 攻 0 / 移 0）。
 *
 * ⚠️ **它不是"散架的样子"**（作者 2026-12-13 改的口径）——
 * 它就是最干净、最素的一具：**没穿甲、没通电**。
 *
 * 「没通电」的两个信号：
 *   ① 面罩那条缝**是暗的**（其余三件是橙红的）
 *   ② 关节里的锈红**淡一档**
 *
 * 它脚边留一小堆**散落的零件**（铆钉、断铜片）——
 * 这是"它是从哪来的"的唯一暗示，但**主体仍然立着**（它要复活）。
 */
export function paintPuppetWreck(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  /* 地面阴影 */
  ctx.beginPath();
  ctx.ellipse(0.6, 0.5, 5.0, 1.9, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(26,30,26,0.34)';
  ctx.fill();

  /* 散落的零件（在身后，先画） */
  for (const [px, py, pr, rot] of [
    [-4.6, -1.2, 0.42, 0.3],
    [-5.6, -2.4, 0.34, 1.1],
    [5.0, -2.0, 0.38, -0.4],
    [6.0, -0.6, 0.3, 0.9],
    [-3.4, -3.6, 0.28, 0.5],
  ] as const) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.rect(-pr, -pr * 0.62, pr * 2, pr * 1.24);
    ctx.fillStyle = BRONZE.dark;
    ctx.fill();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 0.3;
    ctx.stroke();
    ctx.restore();
  }

  /* 基底本体（armor = 0，全露、没通电） */
  paintBase(ctx, 0);

  ctx.restore();
}

/* ═════════════════════════════ 青铜卫 ═════════════════════════════ */

/**
 * 青铜卫：**最标准的一具**（140 血 / 甲 12 / 视野 9 / **移 2**）。
 *
 * 装甲盖住基底 **约 90%**——几乎全包。
 *
 * ⚠️ 注释里那句「它是钉子，不是猎手」**不要按字面画**（作者 2026-13 纠正）。
 * 它**可以移动**（move 2，只是慢）。「钉子」说的是打法（守、不追），不是形。
 *
 * 所以：**站得稳**（重心低、脚分得开、腿粗），但**不贴地、不"钉"住**，
 * 而且**和别的单位一样朝右**。
 */
export function paintBronzeGuard(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  /* 地面阴影（重，因为它沉） */
  ctx.beginPath();
  ctx.ellipse(0.6, 0.6, 6.0, 2.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(26,32,26,0.42)';
  ctx.fill();

  /* 基底（腿已经在里面了） */
  paintBase(ctx, 0.9);

  /*
   * ═══ 厚胸甲（盖住躯干，只露出肋管的下缘）═══
   *
   * 这是"90% 覆盖"的主体：一整块厚板，边缘有几颗大铆钉。
   */
  poly(ctx, [
    [-3.6, BODY.chest + 0.2], [3.9, BODY.chest + 0.2],
    [3.3, BODY.waist + 1.2], [-3.2, BODY.waist + 0.4],
  ], BRONZE.body, EDGE, 0.62);
  /* 受光面（左上一条） */
  poly(ctx, [
    [-3.3, BODY.chest + 0.5], [-0.6, BODY.chest + 0.5],
    [-0.9, BODY.waist + 0.8], [-3.0, BODY.waist + 0.9],
  ], BRONZE.light);
  /* 暗面（右下） */
  poly(ctx, [
    [1.4, BODY.chest + 0.4], [3.6, BODY.chest + 0.4],
    [3.1, BODY.waist + 1.0], [1.2, BODY.waist + 0.6],
  ], BRONZE.dark);
  /* 胸甲中缝（两块板拼的） */
  line(ctx, 0.4, BODY.chest + 0.4, 0.0, BODY.waist + 0.8, BRONZE.dark, 0.45);
  /* 大铆钉四颗（**"机关"的读法全靠它**） */
  for (const [rx, ry] of [
    [-3.0, BODY.chest + 0.9], [3.4, BODY.chest + 0.9],
    [-2.7, BODY.waist + 0.9], [2.8, BODY.waist + 0.9],
  ] as const) {
    ctx.beginPath();
    ctx.arc(rx, ry, 0.32, 0, Math.PI * 2);
    ctx.fillStyle = BRONZE.light;
    ctx.fill();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 0.28;
    ctx.stroke();
  }

  /* 肩甲（两块厚的，方） */
  for (const [sx, col] of [
    [-3.5, BRONZE.dark] as const,
    [4.0, BRONZE.body] as const,
  ]) {
    poly(ctx, [
      [sx - 1.3, BODY.chest - 0.6], [sx + 1.3, BODY.chest - 0.6],
      [sx + 1.5, BODY.chest + 2.0], [sx - 1.4, BODY.chest + 2.0],
    ], col, EDGE, 0.5);
  }
  /*
   * ⚠️ **左臂要画在肩甲之后**（2026-12-13 第一版）。
   *
   * 基底里已经有左臂了，但被后画的肩甲整个盖住，
   * 只剩一截铜条从肩甲下面伸出来——看起来像"手臂断了"。
   *
   * 现在在肩甲**之上**补一条完整的铜臂（粗一档，是"带甲的手臂"），
   * 从肩甲下缘一直垂到腰下。
   */
  poly(ctx, [
    [-4.4, BODY.chest + 1.6], [-3.0, BODY.chest + 2.0],
    [-3.4, BODY.waist + 2.6], [-4.8, BODY.waist + 2.2],
  ], BRONZE.dark, EDGE, 0.5);
  /* 小臂（更粗的一节，末端一块护手） */
  poly(ctx, [
    [-4.8, BODY.waist + 2.2], [-3.4, BODY.waist + 2.6],
    [-3.7, BODY.hip + 1.6], [-5.1, BODY.hip + 1.2],
  ], BRONZE.body, EDGE, 0.5);

  /* 腿甲（盖住腿的上半，**加粗**——它 move 2，要沉） */
  poly(ctx, [
    [-3.3, BODY.hip + 0.4], [-0.3, BODY.hip + 0.2],
    [-0.9, BODY.knee - 0.4], [-3.4, BODY.knee + 0.2],
  ], BRONZE.dark, EDGE, 0.5);
  poly(ctx, [
    [0.6, BODY.hip + 0.2], [3.5, BODY.hip + 0.4],
    [3.9, BODY.knee - 0.2], [1.2, BODY.knee - 0.6],
  ], BRONZE.body, EDGE, 0.5);

  /* 腰甲（一块，压在胸甲下缘） */
  poly(ctx, [
    [-3.2, BODY.waist + 0.6], [3.2, BODY.waist + 1.0],
    [2.6, BODY.hemTop + 0.4], [-2.7, BODY.hemTop + 0.1],
  ], BRONZE.dark, EDGE, 0.5);

  /*
   * ═══ **一只盖住整张脸的大眼睛**（2026-12-13 作者：体现其视野广）═══
   *
   * 视野 9 是全包最高的之一（青铜卫的数值表里唯一离谱的一项）。
   * 「看得远」用**一只大眼睛**表达最直接：
   *
   *   · 它**比面罩还大**——盖住整张脸，甚至从面罩边缘溢出来一点
   *   · **不是"眼睛在面罩上开个洞"**，而是"这只眼睛就是它的脸"
   *   · 瞳孔朝**右前方**（面朝方向）——它正在看远处
   *   · 眼球是铜的（`BRONZE.light`），只有瞳孔是暗的
   *
   * > 这和"探照灯"是一个道理：**看得远的东西，脸上就是一个大光源。**
   */
  {
    /* 眼窝（比面罩大一圈，压在面罩上，边缘溢出去） */
    ctx.beginPath();
    ctx.ellipse(0.35, BODY.headY + 0.3, 2.05, 1.55, -0.06, 0, Math.PI * 2);
    ctx.fillStyle = BRONZE.dark;
    ctx.fill();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 0.5;
    ctx.stroke();

    /* 眼球（铜的，带一圈受光） */
    const g = ctx.createRadialGradient(-0.3, BODY.headY - 0.2, 0.2, 0.35, BODY.headY + 0.3, 1.7);
    g.addColorStop(0, BRONZE.light);
    g.addColorStop(0.7, BRONZE.body);
    g.addColorStop(1, BRONZE.dark);
    ctx.beginPath();
    ctx.ellipse(0.35, BODY.headY + 0.3, 1.7, 1.25, -0.06, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();

    /* 瞳孔：**偏右**（面朝方向），一个竖着的暗椭圆 */
    ctx.beginPath();
    ctx.ellipse(1.0, BODY.headY + 0.32, 0.52, 0.78, -0.06, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30,22,20,0.94)';
    ctx.fill();
    /* 瞳孔里一点锈红（它"通电"，而且在看着你） */
    ctx.beginPath();
    ctx.arc(1.0, BODY.headY + 0.18, 0.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(200,110,60,0.9)';
    ctx.fill();

    /* 眼球的高光（一点白，说明它是玻璃/宝石，不是石头） */
    ctx.beginPath();
    ctx.arc(-0.15, BODY.headY - 0.45, 0.3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(226,236,214,0.55)';
    ctx.fill();

    /* 眼窝的两颗铆钉（固定镜片用的） */
    for (const [rx, ry] of [[-1.5, BODY.headY - 0.5], [1.75, BODY.headY + 1.0]] as const) {
      ctx.beginPath();
      ctx.arc(rx, ry, 0.26, 0, Math.PI * 2);
      ctx.fillStyle = BRONZE.light;
      ctx.fill();
      ctx.strokeStyle = EDGE;
      ctx.lineWidth = 0.26;
      ctx.stroke();
    }
  }

  ctx.restore();
}

/* ═════════════════════════════ 暗影卫 ═════════════════════════════ */

/**
 * 暗影卫：**烧暗影的轻甲机关**（70 血 / **甲 14** / move 4 / `flight: true`）。
 *
 * 装甲只盖 **约 40%**——**大量关节外露**，所以它比青铜卫"轻"。
 *
 * ── 暗影属性怎么表达（作者 2026-12-13）────────────────────────────
 *
 * 「暗影卫需要加一些**和眷属 3 个一样的暗影条**表示其暗影属性，
 *   **不需要翅膀**，直接复用现有的那个黑云。」
 *
 * 所以：
 *   · 身体外围缠 **3~4 条暗影条**（复用 `paintShadowStrand`）
 *   · **不画翅膀**——它飞是靠暗影
 *   · 飞行**直接用 `paintVoidCloud`**
 */
export function paintShadowGuard(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  const t = opts.time ?? 0;
  const air = opts.airborne;

  /* ═══ ① 影子 / 黑云 ═══ */
  if (air) {
    ctx.beginPath();
    ctx.ellipse(0.4, 10.4, 4.0, 1.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(26,10,22,0.2)';
    ctx.fill();
    paintVoidCloud(ctx);
  } else {
    ctx.beginPath();
    ctx.ellipse(0.6, 0.5, 5.2, 2.0, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(26,16,26,0.36)';
    ctx.fill();
  }

  /*
   * ═══ ② 身后两条暗影（先画，人压在它上面）═══
   *
   * 和眷属一样：**前后各有一些，才读成"缠"**。
   */
  const behind: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
    [[4.4, -12.6], [7.0, -15.4], [3.6, -18.0], [-1.0, -16.4]],
    [[-3.6, -8.6], [-7.2, -10.0], [-6.6, -5.8], [-3.0, -4.2]],
  ];
  for (const [i, s] of behind.entries()) {
    paintShadowStrand(ctx, s, 1.35, 0.62, t, i * 2.1, 0);
  }

  /* ═══ ③ 基底（浅装甲）═══ */
  paintBase(ctx, 0.4);

  /* ═══ ④ 轻甲（只盖胸口和肩，**大量关节露出**）═══ */
  /* 胸甲：小一块，只护住心口 */
  poly(ctx, [
    [-1.8, BODY.chest + 1.0], [2.2, BODY.chest + 1.2],
    [1.8, BODY.waist + 2.2], [-1.6, BODY.waist + 2.0],
  ], BRONZE.body, EDGE, 0.55);
  poly(ctx, [
    [-1.6, BODY.chest + 1.2], [-0.2, BODY.chest + 1.2],
    [-0.4, BODY.waist + 2.0], [-1.4, BODY.waist + 2.0],
  ], BRONZE.light);
  /* 尖的护肩（两片，朝上翘——"轻"的表现） */
  for (const [sx, col] of [
    [-3.1, BRONZE.dark] as const,
    [3.6, BRONZE.body] as const,
  ]) {
    poly(ctx, [
      [sx - 1.0, BODY.chest + 0.4], [sx + 0.6, BODY.chest - 1.0],
      [sx + 1.3, BODY.chest + 0.6], [sx - 0.2, BODY.chest + 2.0],
    ], col, EDGE, 0.48);
  }

  /* ═══ ⑤ 两把短刃（burst 2）——双手各一把，朝右下 ═══ */
  for (const [bx0, by0, bx1, by1] of [
    [-3.6, BODY.waist + 1.0, -5.6, BODY.hip + 3.0],
    [5.0, BODY.waist + 2.4, 7.2, BODY.hip + 4.2],
  ] as const) {
    line(ctx, bx0, by0, bx1, by1, '#8ea27a', 0.72);
    line(ctx, bx0, by0, bx1, by1, BRONZE.light, 0.34);
  }

  /* ═══ ⑥ 身前两条暗影（画在人上面）═══ */
  const front: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
    [[6.0, -8.2], [3.0, -11.0], [-2.6, -12.4], [-6.2, -9.8]],
    [[-5.4, -13.4], [-2.0, -11.6], [2.2, -13.8], [5.4, -12.2]],
  ];
  for (const [i, s] of front.entries()) {
    paintShadowStrand(ctx, s, 1.25, 0.68, t, (i + 2) * 1.7, 0);
  }

  ctx.restore();
}

/* ═════════════════════════════ 号卫 ═════════════════════════════ */

/**
 * 号卫：**射得远、打得广、让挨打的人虚下去**（110 血 / 甲 8 / **射程 6 / 溅射 2**）。
 *
 * 装甲盖 **约 60%**：加了号角和稳的下盘，躯干还露着一部分。
 *
 * ── 「号」= **号角**（作者 2026-12-13 按倾向定）──────────────────
 *
 * 依据：`射程 6` + `溅射 2` + `weaken-cry`（削弱号叫）。
 * 这个数值形状完全是一个**声波武器**：打得远、范围大、还带减益。
 *
 * ⚠️ **号角必须画得比身体夸张**——一件法宝的尺寸。
 * 如果只是"一个小喇叭"，玩家读不出"射程 6、溅射 2"。
 */
export function paintHornGuard(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  /* 地面阴影（下盘稳，所以宽） */
  ctx.beginPath();
  ctx.ellipse(0.8, 0.6, 6.4, 2.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(26,32,26,0.4)';
  ctx.fill();

  /* 基底 */
  paintBase(ctx, 0.6);

  /* ═══ ② 胸甲（中等厚度，躯干还露一点）═══ */
  poly(ctx, [
    [-3.0, BODY.chest + 0.6], [3.4, BODY.chest + 0.8],
    [2.8, BODY.waist + 1.6], [-2.7, BODY.waist + 1.2],
  ], BRONZE.body, EDGE, 0.58);
  poly(ctx, [
    [-2.7, BODY.chest + 0.9], [-0.4, BODY.chest + 0.9],
    [-0.7, BODY.waist + 1.4], [-2.5, BODY.waist + 1.4],
  ], BRONZE.light);

  /* ═══ ③ 稳的下盘（腿甲 + 一块重底板）═══ */
  poly(ctx, [
    [-3.4, BODY.hip + 0.2], [3.4, BODY.hip + 0.4],
    [3.0, BODY.knee - 0.6], [-3.0, BODY.knee - 0.8],
  ], BRONZE.dark, EDGE, 0.5);
  /* 底板（横的一块重铜，压在胯上） */
  poly(ctx, [
    [-3.6, BODY.waist + 0.4], [3.6, BODY.waist + 0.8],
    [3.2, BODY.hemTop - 0.2], [-3.2, BODY.hemTop - 0.5],
  ], BRONZE.body, EDGE, 0.52);

  /* ═══ ③ **号角**（画在最上层）═══
   *
   * ⚠️ 两个坑（2026-12-13 第一版）：
   *   ① 让它从肩后绕到嘴前 → **整支被胸甲盖住**，只剩一块绿
   *   ② 改到最上层后，喇叭口画成了**一个方框**，和管身断开
   *
   * 现在：**从嘴前一条连续逐渐张开的曲线**，末尾自然张开成喇叭口——
   * 一笔画完，中间不断开。这样才读成"号角"而不是"管子 + 方块"。
   */
  {
    /*
     * 号角：从嘴（左上方的小口）→ 向右下方张开（大喇叭）。
     *
     * 用一个**连续的路径**：上沿 + 下沿，末端直接形成喇叭口的圆边。
     */
    /*
     * ⚠️ **不能细长**（2026-12-13 作者：「这个喇叭有些太细长了」）。
     *
     * 第一版管身伸到 x=10、喇叭口只有 2 宽 → 整体又长又窄，像根棍子。
     * 号角该是"**短而猛地张开**"：管身短、开口大。
     *
     * 现在：管身只伸到 x≈7.2，**开口高 4.6**（比头还大），
     * 张开的角度更陡（从嘴前就开始扩）。
     */
    ctx.beginPath();
    /* 起点：嘴前的小口（上沿） */
    ctx.moveTo(1.8, BODY.headY + 0.9);
    /* 上沿：向右下、**陡峭地扩开** */
    ctx.bezierCurveTo(4.2, BODY.headY + 0.4, 5.8, BODY.chest + 0.6, 7.0, BODY.chest - 0.6);
    /* 喇叭口的圆边（从右上绕到下，**开得很大**） */
    ctx.bezierCurveTo(9.6, BODY.chest + 0.2, 10.0, BODY.chest + 5.6, 7.4, BODY.chest + 5.4);
    /* 下沿：回到小口 */
    ctx.bezierCurveTo(5.8, BODY.chest + 4.6, 3.6, BODY.headY + 3.2, 1.2, BODY.headY + 2.0);
    ctx.closePath();
    const g = ctx.createLinearGradient(2, BODY.headY, 8, BODY.chest + 3);
    g.addColorStop(0, BRONZE.dark);
    g.addColorStop(0.45, BRONZE.body);
    g.addColorStop(1, BRONZE.light);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 0.58;
    ctx.stroke();

    /* 喇叭口的"内部"：一个深色的椭圆（说明它是空的、张着口） */
    ctx.beginPath();
    ctx.ellipse(8.5, BODY.chest + 2.4, 1.5, 2.9, -0.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(28,40,28,0.94)';
    ctx.fill();
    ctx.strokeStyle = BRONZE.light;
    ctx.lineWidth = 0.55;
    ctx.stroke();
    /* 口内一点锈红（它"通着电"、随时能响） */
    ctx.beginPath();
    ctx.ellipse(8.45, BODY.chest + 2.4, 0.55, 1.1, -0.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(168,96,58,0.68)';
    ctx.fill();

    /* 管身上的两道箍（"机关"的细节） */
    for (const [cx, cy, w] of [
      [3.8, BODY.headY + 4.4, 0.9],
      [5.4, BODY.chest + 2.8, 1.45],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(cx - 0.3, cy - w);
      ctx.lineTo(cx + 0.7, cy + w);
      ctx.strokeStyle = BRONZE.dark;
      ctx.lineWidth = 0.44;
      ctx.stroke();
    }
  }

  ctx.restore();
}
