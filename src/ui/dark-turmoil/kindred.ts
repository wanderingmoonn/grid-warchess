/**
 * 黑暗动乱扩展 · 裔系三兵（眷属 / 后裔 / 子嗣）。
 *
 * ── 设定（`dark-turmoil-packs.ts` §十一）────────────────────────────
 *
 *   「仙帝的直系血脉：眷属 → 后裔 → 子嗣，一层比一层强，也一层比一层'认家'。
 *     共同点：看到弱小的城就撤——它们不是来抢地盘的，是来巡视的。」
 *
 * ── 作者 2026-12-13 定的核心定位 ────────────────────────────────────
 *
 * 「之前画的那些是**没有神志的怪物**，现在画的是**有神志的敌人**，所以要'正常'，
 *   但是通过**缠绕着的暗影**来体现'不正常'。」
 *
 * 这句话决定了整组的画法：
 *
 *   · **本体正常**：人形、正常比例、正常的中式袍子、正常站姿
 *   · **不正常全部交给暗影**：几条暗影缠在身上、绕出去
 *
 * ⚠️ 不要做这些（都试过、都被否了）：
 *   · 不画灰皮（作者：「画成穿黑衣的修士也没什么问题」）
 *   · 不画黑眼（作者：「一格根本体现不出来，不如不画」——一格 20px，眼睛 1~2px）
 *   · 不搞"歪、塌、不对称"（那是骨系的旧口径，已废）
 *
 * ── 三件的区别：**暗影的量**（作者：越靠近尸骸仙帝，暗影越多）──────
 *
 *   眷属（最远）  2~3 条
 *   后裔（近）    4~5 条
 *   子嗣（最近）  7~8 条，几乎裹住
 *
 * 这比"装束分量"更好读：**装束是外加的，暗影是从它身上长出来的。**
 *
 * ── 坐标：照抄修士的人体（`cultivation/parts.ts` 的 `BODY`）────────
 *
 * ⚠️ **不要 import `cultivation/parts.ts`**（2026-12-13 在骨系上踩过）：
 * 那个文件会把 `cultivation/*` 整条依赖链（含 `angled-units.ts`）拉进来，
 * 打包器因此把 `angled-units.ts` **复制成独立 chunk**——
 * `registerAngledUnitArt` 注册进 A 副本、`paintAngledUnit` 查 B 副本，
 * 扩展兵种全部退化成白卡片，**一行报错都没有**。
 *
 * 所以坐标抄一份（`BODY` 是死数字，抄了不会漂）。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { EDGE } from './palette.ts';
import { paintVoidCloud } from './cloud.ts';

/* ───────────────────────────── 工具 ───────────────────────────── */

/** 照抄 `cultivation/parts.ts` 的 BODY（见文件头：不能 import） */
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

/** 把一个 `#rrggbb` 按比例调明暗（`+` 变亮、`-` 变暗） */
function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff].map((v) => {
    const x = amt >= 0 ? v + (255 - v) * amt : v * (1 + amt);
    return Math.max(0, Math.min(255, Math.round(x)));
  });
  return `#${ch.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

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

/* ───────────────────── 袍子 + 人体（三件共用） ───────────────────── */

/**
 * 画一具**穿中式袍子的人**（照抄修士那套结构）。
 *
 * 结构照 `drawRobedBody` 的两段式：
 *
 *   ① 下摆  -9.8 → -6.2  （**腿必须露出来**）
 *   ② 上身  -15.4 → -9.6
 *   ③ 腰带  -10.2 → -9.2 （压在两段接缝上）
 *
 * ⚠️ 为什么必须分段：不分段就是一整块从肩拖到胯的梯形，
 * **没有腰线、没有体态**，袍子把腿和腰全糊住了（修士那边踩过）。
 */
function paintRobedFigure(
  ctx: CanvasRenderingContext2D,
  robe: string,
  /** 头的处理（三件不同：眷属是兜帽、子嗣是披散的长发） */
  head: 'hood' | 'long' | 'bare',
  /** 剑的红光强度（0~1，地位越高越强） */
  swordGlow: number,
  /** 时间（红光的脉动用） */
  t: number,
  /** 是否让红光脉动（只有子嗣） */
  animated: boolean,
): void {
  const mid = shade(robe, -0.10);
  const lit = shade(robe, 0.14);
  const dark = shade(robe, -0.30);
  const skin = '#b9a294';
  const skinShade = '#8e7a70';

  /*
   * ─── 腿：**照抄民兵/剑士的腿**（`drawSwordsmanSoldier` 185~190 行）─────
   *
   * ⚠️ **朝向的实测结论**（2026-12-13 第三版，用户：
   *     「不论是修士甚至是民兵都能一眼看出朝向，这6个单位就看不出来」）。
   *
   * 我把民兵的坐标算出来对比，发现我前两版都没抓到重点：
   *
   *   |          | 民兵/剑士                        | 我原来的           |
   *   |----------|----------------------------------|--------------------|
   *   | 前腿     | x **0.1 → 2.6**（斜 2.5！）      | 几乎垂直            |
   *   | 后腿     | x -2.0 → -2.4（几乎垂直，斜 0.4）| 几乎垂直            |
   *   | 前鞋     | 横跨 x **0.9 → 3.2**（宽 2.3）   | 方块 0.8 宽         |
   *   | 后鞋     | 横跨 x **-3.8 → -1.9**（宽 1.9） | 方块                |
   *
   * **两个真正的朝向信号：**
   *
   *   ① **前腿大幅斜向右**（斜 2.5 个单位）——这是最强的一条
   *   ② **鞋是横着的长条**（宽 2 出头），脚尖朝右
   *
   * 后腿反而是**几乎垂直**的（斜 0.4）——它不是"往后撑着"，
   * 而是"站直了支撑"，让前腿斜出去的部分显得是在**迈步**。
   *
   * > 我前两版都以为"两腿分得越开越有朝向"，所以把两条腿对称地往外斜。
   * > 那是"大八字"，不是"迈步"——**对称就没有方向**。
   * > 有朝向的站姿是**不对称**的：一条腿斜出去，一条腿站直。
   */
  const stride = 1.0;
  /* 后腿（**几乎垂直**：x -2.0 → -2.4） */
  poly(ctx, [
    [-2.0, BODY.hip], [-0.4, BODY.hip],
    [-1.3 * stride - 1.1, BODY.foot - 0.4], [-2.7 * stride - 0.9, BODY.foot - 0.5],
  ], dark, EDGE, 0.5);
  /* 后鞋（横条，宽 1.9） */
  poly(ctx, [
    [-2.9 * stride - 0.9, BODY.foot - 0.8], [-1.0 * stride - 0.9, BODY.foot - 0.6],
    [-0.9 * stride - 0.8, BODY.foot + 0.5], [-3.0 * stride - 0.9, BODY.foot + 0.4],
  ], '#2c272e', EDGE, 0.42);

  /* 前腿（**大幅斜向右**：x 0.1 → 2.6，这是朝向的主信号） */
  poly(ctx, [
    [0.1, BODY.hip], [1.9, BODY.hip + 0.2],
    [2.1 * stride + 0.5, BODY.foot - 0.2], [0.5 * stride + 0.4, BODY.foot - 0.2],
  ], mid, EDGE, 0.5);
  /* 前鞋（横条，宽 2.3，脚尖朝右） */
  poly(ctx, [
    [0.5 * stride + 0.4, BODY.foot - 0.6], [2.6 * stride + 0.6, BODY.foot - 0.4],
    [2.8 * stride + 0.6, BODY.foot + 0.7], [0.5 * stride + 0.4, BODY.foot + 0.7],
  ], '#3a343c', EDGE, 0.42);

  /*
   * ═══ **侧身倾斜：这是朝向最主要的一层**（2026-12-13 第四版）═══════
   *
   * ⚠️ 前三版只改腿，还是没有朝向。对照民兵的代码才发现真正的差别：
   *
   *   `drawSwordsmanSoldier` 第 192 行：  `const lean = front ? 0.6 : 0.25;`
   *
   * 这个 `lean` 是**整个上半身往面朝方向平移的量**——注意它出现在
   * **衣服、肩、头的每一处坐标**里（`-2.7 + lean`、`2.5 + lean`）。
   *
   * 也就是说：**人的上半身整体向右偏 0.6，腿在下面撑着。**
   * 这样人就是"侧着身、面朝右"的。
   *
   * 我前几版把躯干画成**左右对称**（-3.35 到 +3.35、中心 0），
   * 所以无论腿怎么改，上半身永远是**正面朝向观众**——
   * 那当然没有朝向感。
   *
   * > **朝向 = 上半身偏一边 + 一侧腿斜出去。**
   * > 只改一个都不够：只偏上身 = 站着歪；只斜腿 = 正面站但脚歪。
   */
  const lean = 0.6;

  /* ─── ① 下摆（胯下那段，短）─────────────────────────────────── */
  const shHalf = 3.35;
  const waistHalf = 2.35;
  const hemHalf = 2.85;
  poly(ctx, [
    [-waistHalf, BODY.hemTop], [waistHalf * 0.95, BODY.hemTop],
    [hemHalf, BODY.hemBot], [-hemHalf, BODY.hemBot - 0.2],
  ], mid, EDGE, 0.55);
  /* 受光块（左上） */
  poly(ctx, [
    [-waistHalf + 0.15, BODY.hemTop - 0.15], [-0.2, BODY.hemTop - 0.15],
    [-0.3, BODY.hemBot - 0.2], [-hemHalf + 0.45, BODY.hemBot - 0.35],
  ], lit);
  /* 背光块（右下） */
  poly(ctx, [
    [0.9, BODY.hemTop - 0.1], [waistHalf * 0.9, BODY.hemTop - 0.1],
    [hemHalf - 0.3, BODY.hemBot - 0.1], [0.8, BODY.hemBot - 0.25],
  ], dark);

  /* ─── ② 上身（独立的衣服块）─────────────────────────────────── */
  /* 上身整体 +lean（侧身） */
  poly(ctx, [
    [-shHalf + lean, BODY.chest + 0.1], [shHalf + lean, BODY.chest + 0.1],
    [waistHalf * 1.02, BODY.waist + 0.2], [-waistHalf * 1.02, BODY.waist + 0.2],
  ], mid, EDGE, 0.58);
  /* 左上一道斜的受光（布料的读法：不是整块亮，是一条） */
  poly(ctx, [
    [-shHalf + 0.2 + lean, BODY.chest + 0.3], [-0.4 + lean, BODY.chest + 0.3],
    [-0.6, BODY.waist + 0.4], [-waistHalf + 0.3, BODY.waist + 0.45],
  ], lit);
  /* 右下暗 */
  poly(ctx, [
    [1.2 + lean, BODY.chest + 0.25], [shHalf - 0.2 + lean, BODY.chest + 0.25],
    [waistHalf - 0.3, BODY.waist + 0.35], [1.0, BODY.waist + 0.4],
  ], dark);

  /* 衣襟（中间一道竖的，交叉领） */
  ctx.beginPath();
  ctx.moveTo(-0.5, BODY.chest + 0.2);
  ctx.quadraticCurveTo(0.4, BODY.chest + 4.0, 1.1, BODY.waist + 0.3);
  ctx.strokeStyle = shade(robe, -0.45);
  ctx.lineWidth = 0.55;
  ctx.stroke();

  /* ─── ③ 腰带 ────────────────────────────────────────────────── */
  poly(ctx, [
    [-waistHalf - 0.1, BODY.waist + 0.5], [waistHalf + 0.1, BODY.waist + 0.5],
    [waistHalf + 0.1, BODY.waist - 0.45], [-waistHalf - 0.1, BODY.waist - 0.45],
  ], shade(robe, -0.5), EDGE, 0.4);

  /*
   * ─── 广袖：**只画左袖**（2026-12-13 第十版）────────────────────
   *
   * ⚠️ 这里原来有「左袖 + 右袖」两段，都画成**垂下来**的。
   * 后来又把"持剑的右臂"画成**伸出去**的，
   * 于是右边同时存在**一条垂着的袖子 + 一条伸出的手臂**——
   * 看上去像长了三个手臂（用户：「貌似旧手臂还画出来了，
   * 导致看上去有3个手臂」）。
   *
   * **右臂现在握剑伸出去了，就不该再有一条垂着的右袖。**
   * 只有左手还垂着，所以只留左袖。
   */
  poly(ctx, [
    [-shHalf - 0.1, BODY.chest + 0.4], [-shHalf - 1.3, BODY.chest + 1.2],
    [-shHalf - 1.5, BODY.waist + 0.6], [-shHalf + 0.2, BODY.waist - 0.2],
  ], dark, EDGE, 0.5);
  /* 袖口的暗边（让袖子有开口的厚度） */
  poly(ctx, [
    [-shHalf - 1.5, BODY.waist + 0.6], [-shHalf + 0.2, BODY.waist - 0.2],
    [-shHalf + 0.25, BODY.waist - 0.55], [-shHalf - 1.45, BODY.waist + 0.28],
  ], shade(robe, -0.45));

  /*
   * ══════════════════════════════════════════════════════════════
   *  **手臂 + 剑：一条直线（2026-12-13 第九版）**
   *
   *  作者：「这个手臂和剑没有成一条直线，同时看上去也没挥开，
   *         不用管会不会挥到其他格子上的问题。」
   * ══════════════════════════════════════════════════════════════
   *
   * ── 上一版为什么不像一条直线 ────────────────────────────────────
   *
   * 手臂和剑是**分开写死的两段坐标**，实际算出来：
   *
   *     手臂  角度 62.5°   （3.45,-14.60) → (5.95,-9.80)
   *     剑    角度 77.6°   （5.50,-10.60) → (8.00, 0.80)
   *     夹角差 **15.1°**，握把离手端点 **0.92** —— 是"折"的，不是直的。
   *
   * ── 现在的做法：**先定一条直线，再按比例切分** ──────────────────
   *
   *     起点 = 右肩
   *     终点 = 剑尖（挥到最远的地方）
   *     手   = 这条线上 42% 处
   *
   * 手臂画「起点 → 手」，剑画「手 → 终点」，
   * 两段共用同一个方向向量，**在数学上就是一条直线**，永远不会歪。
   *
   * ── "挥开"靠角度：62.5° → **48°**
   *
   * 62.5° 是"往斜下捅"（接近垂直），48° 才像"横着挥出去"。
   * 角度越平，手臂伸得越远，越像蓄势待挥。
   *
   * ⚠️ 作者明确说「**不用管会不会挥到其他格子上的问题**」——
   * 所以这里放心伸到 17 个单位（差不多一整格半外），不要为了"不越界"往回缩。
   */
  {
    /* ── 一条直线：右肩 → 剑尖 ── */
    const sx = shHalf + 0.2, sy = BODY.chest + 0.6;
    const L = 17.0;
    const angRad = (48 * Math.PI) / 180;
    const ex = sx + L * Math.cos(angRad), ey = sy + L * Math.sin(angRad);
    /* 手在这条线的 42% 处（手臂比剑短一点，符合人体比例） */
    const gripT = 0.42;
    const gx = sx + (ex - sx) * gripT, gy = sy + (ey - sy) * gripT;
    /* 方向与法线（画宽度用） */
    const ux = Math.cos(angRad), uy = Math.sin(angRad);
    const nx = -uy, ny = ux;

    /* ── 手臂：起点 → 手（粗，是袖子里的胳膊） ── */
    const armW = 1.55;
    poly(ctx, [
      [sx + nx * armW * 0.5, sy + ny * armW * 0.5],
      [gx + nx * armW * 0.42, gy + ny * armW * 0.42],
      [gx - nx * armW * 0.42, gy - ny * armW * 0.42],
      [sx - nx * armW * 0.5, sy - ny * armW * 0.5],
    ], shade(robe, -0.06), EDGE, 0.48);
    /* 手臂上沿受光（一条细的，让袖子有圆柱感） */
    poly(ctx, [
      [sx + nx * armW * 0.42, sy + ny * armW * 0.42],
      [gx + nx * armW * 0.34, gy + ny * armW * 0.34],
      [gx + nx * armW * 0.05, gy + ny * armW * 0.05],
      [sx + nx * armW * 0.08, sy + ny * armW * 0.08],
    ], shade(robe, 0.12));

    /* ── 手：握在剑柄上（一小块，压在手臂末端） ── */
    poly(ctx, [
      [gx + nx * 0.85, gy + ny * 0.85],
      [gx + ux * 0.5 + nx * 0.75, gy + uy * 0.5 + ny * 0.75],
      [gx + ux * 0.5 - nx * 0.75, gy + uy * 0.5 - ny * 0.75],
      [gx - nx * 0.85, gy - ny * 0.85],
    ], skin, EDGE, 0.42);

    /* ── 剑：手 → 剑尖（**同一个方向向量**，所以一定共线） ── */
    /*
     * ═══ **剑的红光：地位越高越强**（2026-12-13 第十版）═══
     *
     * 作者：「三者地位越高剑的红光越强。」
     *
     * 这一层是**在剑身之前**画的光晕（贴着剑身两侧）。
     * 用"沿剑身的一串椭圆"而不是一个大渐变：
     * 大渐变会糊成一片红雾，看不清剑在哪；
     * 沿剑排几个椭圆，读出来是"**剑本身在发红光**"。
     */
    if (swordGlow > 0.02) {
      /* 子嗣的红光会脉动（它是顶点），另外两件是静的 */
      const gp = animated ? 0.75 + Math.sin((t / 2.4) * Math.PI * 2) * 0.25 : 1;
      const ga = swordGlow * gp;
      const N = 7;
      for (let i = 0; i <= N; i += 1) {
        const k = i / N;
        const px = gx + (ex - gx) * k;
        const py = gy + (ey - gy) * k;
        /* 靠近握把细一点，中间略粗（剑身中段最亮） */
        /*
         * ⚠️ **红光要够大够亮**（2026-12-13 第十一版，用户：「这个剑的红光不明显」）。
         *
         * 第一版：半径 1.5、alpha 0.42 —— 而剑身自己就有 1.0 宽，
         * 光只比剑宽一点点，**被剑身整个盖住了**。
         *
         * 现在：半径 3.4（**比剑宽 3 倍多**），alpha 提到 0.75。
         * 光必须**明显宽出剑身**才看得见——贴着剑的光等于没有。
         */
        const rr = (2.7 - Math.abs(k - 0.55) * 2.0) * (0.55 + ga * 0.7);
        const g = ctx.createRadialGradient(px, py, 0.1, px, py, Math.max(rr, 0.2));
        g.addColorStop(0, `rgba(255,96,72,${(0.62 * ga).toFixed(3)})`);
        g.addColorStop(0.45, `rgba(226,44,38,${(0.38 * ga).toFixed(3)})`);
        g.addColorStop(1, 'rgba(160,20,26,0)');
        ctx.beginPath();
        ctx.ellipse(px, py, rr, rr * 0.82, 0, 0, Math.PI * 2);
        ctx.fillStyle = g;
        ctx.fill();
      }
    }

    const sw = 0.5;
    /* 剑身 */
    poly(ctx, [
      [gx + nx * sw, gy + ny * sw],
      [ex + nx * 0.06, ey + ny * 0.06],
      [ex - nx * 0.06, ey - ny * 0.06],
      [gx - nx * sw, gy - ny * sw],
    ], '#9aa4b0', EDGE, 0.38);
    /* 高光（靠上沿一道细的） */
    poly(ctx, [
      [gx + nx * sw * 0.55, gy + ny * sw * 0.55],
      [ex + nx * 0.02, ey + ny * 0.02],
      [ex - nx * 0.02, ey - ny * 0.02],
      [gx + nx * sw * 0.1, gy + ny * sw * 0.1],
    ], '#dbe2ea');

    /*
     * **剑身自己发红光**（画在剑身之上）。
     *
     * 只画剑"下面"的光晕还不够——剑身是浅灰的，会把光挡住，
     * 远处读成"一把普通的剑 + 一圈可疑的红边"。
     *
     * 这一层让**刃口本身透出红色**：沿剑身铺一条渐变的红，
     * 越靠中段越浓。这样"剑在发光"和"剑旁边有光"是两件事，都要有。
     */
    if (swordGlow > 0.02) {
      const gp2 = animated ? 0.8 + Math.sin((t / 2.4) * Math.PI * 2) * 0.2 : 1;
      const g2 = ctx.createLinearGradient(gx, gy, ex, ey);
      g2.addColorStop(0, `rgba(255,70,56,${(0.24 * swordGlow * gp2).toFixed(3)})`);
      g2.addColorStop(0.45, `rgba(255,104,80,${(0.5 * swordGlow * gp2).toFixed(3)})`);
      g2.addColorStop(0.88, `rgba(255,58,48,${(0.42 * swordGlow * gp2).toFixed(3)})`);
      g2.addColorStop(1, `rgba(255,236,216,${(0.6 * swordGlow * gp2).toFixed(3)})`);
      ctx.beginPath();
      ctx.moveTo(gx + nx * sw * 0.82, gy + ny * sw * 0.82);
      ctx.lineTo(ex + nx * 0.04, ey + ny * 0.04);
      ctx.lineTo(ex - nx * 0.04, ey - ny * 0.04);
      ctx.lineTo(gx - nx * sw * 0.82, gy - ny * sw * 0.82);
      ctx.closePath();
      ctx.fillStyle = g2;
      ctx.fill();
      /* 刃口那道最亮的线（整把剑的"发光中心"） */
      ctx.beginPath();
      ctx.moveTo(gx + nx * sw * 0.15, gy + ny * sw * 0.15);
      ctx.lineTo(ex, ey);
      ctx.strokeStyle = `rgba(255,214,196,${(0.75 * swordGlow * gp2).toFixed(3)})`;
      ctx.lineWidth = 0.26;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    /* 护手（横的一小条，垂直于剑身） */
    poly(ctx, [
      [gx + ux * 0.15 + nx * 1.35, gy + uy * 0.15 + ny * 1.35],
      [gx + ux * 0.15 - nx * 1.35, gy + uy * 0.15 - ny * 1.35],
      [gx + ux * 0.45 - nx * 1.25, gy + uy * 0.45 - ny * 1.25],
      [gx + ux * 0.45 + nx * 1.25, gy + uy * 0.45 + ny * 1.25],
    ], '#6e7884', EDGE, 0.32);
    /* 握把（手后面一小截） */
    poly(ctx, [
      [gx - ux * 0.9 + nx * 0.34, gy - uy * 0.9 + ny * 0.34],
      [gx - ux * 0.9 - nx * 0.34, gy - uy * 0.9 - ny * 0.34],
      [gx + ux * 0.1 - nx * 0.36, gy + uy * 0.1 - ny * 0.36],
      [gx + ux * 0.1 + nx * 0.36, gy + uy * 0.1 + ny * 0.36],
    ], '#4a3a30', EDGE, 0.3);
  }

  /* ─── 头 ────────────────────────────────────────────────────── */
  /* 脖子（跟着 lean 偏） */
  const hx = 0.1 + lean;
  poly(ctx, [
    [-0.7 + hx - 0.1, BODY.shoulderEdge + 0.2], [0.7 + hx - 0.1, BODY.shoulderEdge + 0.2],
    [0.7 + hx - 0.1, BODY.headY + 1.4], [-0.7 + hx - 0.1, BODY.headY + 1.4],
  ], skinShade, EDGE, 0.4);
  /*
   * ══════════════════════════════════════════════════════════════
   *  **头 + 头发：朝向的主要来源**
   *  （2026-12-13 第六版，作者：「这个头部朝向不明显，并且眷属三兵的头发
   *    都消失或者位置错乱了，头发画法也是能体现朝向的。」）
   * ══════════════════════════════════════════════════════════════
   *
   * ── 我上一版的两个错 ─────────────────────────────────────────
   *
   *   ① **头发整段被我删掉了**（替换头部时把后面的代码一起切了），
   *      所以三件的头发消失，兜帽/长发的位置也没有基座。
   *   ② 头发即使有，也不能画成**对称的椭圆盖**——那没有朝向。
   *
   * ── 修士的头发为什么能体现朝向 ─────────────────────────────────
   *
   * `drawCrown` 的头顶轮廓**本身就不对称**：
   *
   *     [hx-1.85, hy-1.15]   左鬓角（只到 -1.85，贴脸）
   *     [hx-1.55, hy-2.55]   左额角（高）
   *     [hx-0.10, hy-3.15]   **头顶偏左**
   *     [hx+1.40, hy-2.60]   右额角（**更矮、更靠外**）
   *     [hx+1.75, hy-1.15]   右鬓角（**更外，+1.75**）
   *
   * 右边两个点都比左边**低一点、外一点**——头发整体朝右"压过去"，
   * 于是头看起来是**侧着的**。
   *
   * 再加一条**垂到右肩的散发**：那条线直接告诉玩家"后脑在这边"。
   *
   * ── 顺序（关键）────────────────────────────────────────────────
   *
   *   **头发在脸之前画**（贴着头顶，被脸压住一点），
   *   **发髻在最上面**。顺序反了头发会盖住脸。
   */

  /* ─── ① 头发（**在脸之前**，轮廓不对称）─── */
  const hair = '#241f26';
  const hairLit = '#3a3340';
  poly(ctx, [
    [hx - 1.85, BODY.headY - 1.15],   /* 左鬓角 */
    [hx - 1.55, BODY.headY - 2.55],   /* 左额角（高） */
    [hx - 0.10, BODY.headY - 3.15],   /* 头顶（偏左） */
    [hx + 1.40, BODY.headY - 2.60],   /* 右额角（矮、外） */
    [hx + 1.75, BODY.headY - 1.15],   /* 右鬓角（更外） */
  ], hair, EDGE, 0.46);
  /* 头顶受光的一小块（有高光才看得出是头发，不是黑帽） */
  poly(ctx, [
    [hx - 1.1, BODY.headY - 2.3], [hx - 0.1, BODY.headY - 2.85],
    [hx + 0.8, BODY.headY - 2.35], [hx - 0.75, BODY.headY - 1.95],
  ], hairLit);

  /* ─── ② 六边形脸（压在头发下沿上）─── */
  poly(ctx, [
    [hx - 1.6, BODY.headY - 1.3], [hx + 1.5, BODY.headY - 1.3], [hx + 1.8, BODY.headY + 0.5],
    [hx + 0.9, BODY.headY + 2.0], [hx - 1.1, BODY.headY + 2.0], [hx - 1.7, BODY.headY + 0.5],
  ], skin, EDGE, 0.5);
  /* 右侧暗面（脸转过去了） */
  poly(ctx, [
    [hx + 0.2, BODY.headY - 1.1], [hx + 1.4, BODY.headY - 1.1],
    [hx + 1.6, BODY.headY + 0.5], [hx + 0.8, BODY.headY + 1.8], [hx + 0.1, BODY.headY + 1.8],
  ], skinShade);
  /* **眼睛偏右**（`hx + 0.55`，不是正中——朝向最强的信号） */
  ctx.fillStyle = '#241f26';
  ctx.fillRect(hx + 0.55, BODY.headY + 0.05, 0.62, 0.52);
  /* 一道鼻梁阴影（在眼睛右边一点，加强"转过去"） */
  ctx.fillStyle = 'rgba(120,96,88,0.35)';
  ctx.fillRect(hx + 1.25, BODY.headY - 0.1, 0.3, 1.1);

  /* ─── ③ 鬓发垂到右肩（**朝向的第二个信号**：后脑在这边）─── */
  /* 左鬓发（细一缕，只到肩。**别太宽**，宽了像帘子挡住脸） */
  poly(ctx, [
    [hx - 1.85, BODY.headY - 1.0], [hx - 1.45, BODY.headY - 0.9],
    [hx - 2.0, BODY.chest + 3.4], [hx - 2.45, BODY.chest + 3.0],
  ], hair, EDGE, 0.38);
  /* 右侧一缕（更短，压在肩上） */
  poly(ctx, [
    [hx + 1.5, BODY.headY - 1.0], [hx + 1.7, BODY.headY - 0.8],
    [hx + 1.95, BODY.chest + 4.0], [hx + 1.6, BODY.chest + 4.2],
  ], hair, EDGE, 0.36);

  /* ─── ④ 发髻 + 金簪（照修士 drawCrown，位置跟 hx 对齐）─── */
  const bunY = BODY.headY - 2.6;
  ctx.beginPath();
  ctx.arc(hx - 0.2, bunY, 0.88, 0, Math.PI * 2);
  ctx.fillStyle = hair;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.38;
  ctx.stroke();
  /* 束发带（压发髻下方） */
  poly(ctx, [
    [hx - 1.15, BODY.headY - 2.1], [hx + 0.75, BODY.headY - 2.05],
    [hx + 0.7, BODY.headY - 1.55], [hx - 1.1, BODY.headY - 1.6],
  ], shade(robe, -0.2));
  /* 金簪横插 */
  ctx.beginPath();
  ctx.moveTo(hx - 2.0, bunY + 0.4);
  ctx.lineTo(hx + 1.5, bunY - 0.3);
  ctx.strokeStyle = '#c9a656';
  ctx.lineWidth = 0.5;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(hx + 1.55, bunY - 0.32, 0.24, 0, Math.PI * 2);
  ctx.fillStyle = '#e8cf85';
  ctx.fill();

  /* ─── ⑤ 三件的区别（都在头发上，不动脸）─── */
  if (head === 'hood') {
    /*
     * 兜帽：罩住头顶+后脑，**前面开口露出脸**。
     * 开口朝右下（面朝方向），所以兜帽本身也是侧着的。
     */
    poly(ctx, [
      [hx - 2.15, BODY.headY + 0.5], [hx - 1.95, BODY.headY - 1.9],
      [hx - 0.2, BODY.headY - 3.4], [hx + 1.5, BODY.headY - 2.7],
      [hx + 1.0, BODY.headY - 1.7], [hx + 0.1, BODY.headY - 2.4],
      [hx - 1.35, BODY.headY - 1.3], [hx - 1.5, BODY.headY + 0.5],
    ], shade(robe, -0.55), EDGE, 0.45);
    /* 帽檐的一道亮边（让它有厚度，不是一张纸） */
    ctx.beginPath();
    ctx.moveTo(hx - 1.5, BODY.headY + 0.5);
    ctx.quadraticCurveTo(hx - 0.2, BODY.headY - 2.6, hx + 1.1, BODY.headY - 1.9);
    ctx.strokeStyle = shade(robe, -0.3);
    ctx.lineWidth = 0.4;
    ctx.stroke();
  } else if (head === 'long') {
    /*
     * 披散的长发：从后脑垂到胸口。
     * **全部垂在左后**（后脑那边），右侧只留一缕——这样头就是"转过去的"。
     */
    for (const [x0, y1, w0, w1] of [
      [-2.1, BODY.chest + 3.4, 0.75, 0.95],
      [-1.5, BODY.chest + 2.8, 0.7, 0.85],
    ] as const) {
      poly(ctx, [
        [hx + x0 - w0 * 0.5, BODY.headY - 1.2], [hx + x0 + w0 * 0.5, BODY.headY - 1.2],
        [hx + x0 - 0.4 + w1 * 0.5, y1], [hx + x0 - 0.4 - w1 * 0.5, y1 - 0.4],
      ], hair, EDGE, 0.36);
    }
  }
}

/* ──────────────────────── 缠绕的暗影（核心） ──────────────────────── */

/**
 * 画**缠在身上的暗影**——这是"不正常"的唯一来源。
 *
 * ── 为什么用"条"而不是"团" ──────────────────────────────────────
 *
 * 影系用的是**团**（暗影团、散边），因为它是"没有形状的东西"。
 * 裔系是**有神志的人**，暗影是**缠在他身上的**——所以用**条**：
 *
 *   一条暗影 = 一条从身上长出去、又绕回来的带子
 *
 * **"绕回来"是关键**：只往外散（像影系那样）读成"他在冒烟"；
 * 绕一圈再贴回身上，才读成"**有东西缠着他**"。
 *
 * ── 画法：每一条都是"三段" ──────────────────────────────────────
 *
 *   ① 起手（贴着衣服，很暗、很窄）
 *   ② 中间（绕出去，最宽最实）
 *   ③ 收尾（绕回来，渐淡到消失）
 *
 * 三段用同一根曲线，三条粗细不同的描边叠出来——这样一条影子有"体积"。
 */
function paintShadowStrand(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  w: number,
  alpha: number,
  /** 时间：让暗影轻微摆动（**顶点才用，小兵是静止的**） */
  t: number,
  /** 摆动的相位（每条错开，不然会一起动） */
  phase: number,
  /** 摆动幅度（0 = 完全静止） */
  sway: number,
): void {
  /* 摆动：沿曲线的法线轻微位移（用时间调相位） */
  const s = Math.sin(t * 0.9 + phase) * sway;
  const drawn = pts.map(([x, y], i) => {
    const tt = i / (pts.length - 1);
    /* 中间摆得最多，两端固定（它缠在衣服上，不会整条飘走） */
    const k = Math.sin(tt * Math.PI);
    return [x + s * k, y + s * 0.35 * k] as const;
  });

  const path = (): void => {
    ctx.beginPath();
    ctx.moveTo(drawn[0]![0], drawn[0]![1]);
    /* 用二次曲线串起来，比直线软 */
    for (let i = 1; i < drawn.length - 1; i += 1) {
      const xc = (drawn[i]![0] + drawn[i + 1]![0]) / 2;
      const yc = (drawn[i]![1] + drawn[i + 1]![1]) / 2;
      ctx.quadraticCurveTo(drawn[i]![0], drawn[i]![1], xc, yc);
    }
    const last = drawn[drawn.length - 1]!;
    ctx.lineTo(last[0], last[1]);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  /*
   * ⚠️ **三层描边的宽度比要拉大**（2026-12-13 第二版）。
   *
   * 第一版是 2.1 / 1.35 / 1.0 —— 三层几乎一样粗，
   * 叠出来是一条**边缘清晰、像缎带**的东西，不像烟。
   *
   * 现在 3.4 / 1.9 / 1.0：外圈**宽得多也淡得多**，
   * 边缘就化开了，读成"烟从身上飘出去"。
   *
   * 这是"烟"和"带子"的唯一区别：**有没有一段逐渐变淡的宽度。**
   */
  path();
  ctx.strokeStyle = `rgba(64,38,96,${(alpha * 0.22).toFixed(3)})`;
  ctx.lineWidth = w * 3.4;
  ctx.stroke();
  path();
  ctx.strokeStyle = `rgba(48,26,76,${(alpha * 0.5).toFixed(3)})`;
  ctx.lineWidth = w * 1.9;
  ctx.stroke();
  path();
  ctx.strokeStyle = `rgba(28,15,48,${alpha.toFixed(3)})`;
  ctx.lineWidth = w;
  ctx.stroke();
}

/* ─────────────────────────── 三件的公共画法 ────────────────────────── */

/**
 * 三件共用：画完人，再缠上 N 条暗影。
 *
 * @param strands 暗影的条数（**三件唯一的区别**）
 * @param robe 袍色
 * @param head 头的处理
 * @param scale 整体缩放（子嗣大一点）
 * @param animated 是否摆动（只有子嗣摆动）
 */
function paintHeir(
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
  config: {
    strands: ReadonlyArray<ReadonlyArray<readonly [number, number]>>;
    robe: string;
    head: 'hood' | 'long' | 'bare';
    scale: number;
    animated: boolean;
    /** 暗影的总浓度（默认 1；条数多的那件调低，让人的轮廓透出来） */
    strandsAlpha?: number;
    /**
     * 剑的红光强度（0~1）。
     * **地位越高越强**：眷属 0.34 / 后裔 0.62 / 子嗣 1.0。
     */
    swordGlow?: number;
    /** 附近漂着黑色符文（只有子嗣有——这是他"更高一级"的标志） */
    runes?: boolean;
  },
): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);
  ctx.scale(config.scale, config.scale);

  const t = opts.time ?? 0;
  const airborne = opts.airborne;

  /* ═══ ① 影子 / 黑云 ═══ */
  if (airborne) {
    /* 永久飞行：地面一个小投影 + 脚下黑云（和人形飞行单位共用同一个） */
    ctx.beginPath();
    ctx.ellipse(0.5, 10.4, 4.2, 1.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(26,10,22,0.2)';
    ctx.fill();
    paintVoidCloud(ctx);
  } else {
    ctx.beginPath();
    ctx.ellipse(0.5, 0.5, 5.4, 1.9, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(34,14,26,0.36)';
    ctx.fill();
  }

  /*
   * ═══ ② **身体后面的暗影**（先画，人压在它上面）═══
   *
   * 有两条暗影是"从背后绕出来"的——它们必须画在人后面，
   * 否则会像贴纸。**前后各画一些，才是"缠"**。
   */
  const behind = config.strands.slice(0, 2);
  const sa = config.strandsAlpha ?? 1;
  for (const [i, s] of behind.entries()) {
    paintShadowStrand(ctx, s, 1.35, 0.55 * sa, t, i * 2.1, config.animated ? 0.7 : 0);
  }

  /* ═══ ③ 人（正常的人形 + 中式袍子）═══ */
  paintRobedFigure(ctx, config.robe, config.head, config.swordGlow ?? 0, t, config.animated);

  /*
   * ═══ ④ **缠在身上的暗影**（画在人上面）═══
   *
   * 剩下的从第二条之后开始——它们绕过手臂、腰带、胸口，
   * 画在衣服之上才读成"缠着"。
   */
  const front = config.strands.slice(2);
  for (const [i, s] of front.entries()) {
    paintShadowStrand(ctx, s, 1.25, 0.62 * sa, t, (i + 2) * 1.7, config.animated ? 0.85 : 0);
  }

  /*
   * ═══ ⑤ **黑色符文**（只有子嗣）══════════════════════════════════
   *
   * 作者：「子嗣周围的暗影条减少到和后裔一样，然后增加一些黑色符文飘在附近。」
   *
   * **必须画在最后**（2026-12-13 撞过）：放在暗影之前的版本里，
   * 符文被后画的暗影整条盖住了，一个都看不见。
   *
   * 画法要点：
   *   · 形状要"像字"：几笔折线，**不能是方框/圆圈**（那是几何，不是字）
   *   · 大小不一、朝向不同（转着飘才像"活的经文"）
   *   · **黑色会被暗影吞掉** → 先描一圈紫色外发光，把字从暗影里"抠"出来
   *   · 离开身体，散布在周围一圈，缓慢浮动（周期互质）
   */
  if (config.runes) {
    const runeSeeds: ReadonlyArray<readonly [number, number, number, number, number]> = [
      [-6.8, -16.0, 1.05, 0.3, 5.7],
      [6.6, -13.2, 0.9, -0.5, 7.3],
      [-5.4, -6.2, 0.85, 1.1, 6.1],
      [7.8, -4.4, 0.8, 0.8, 8.9],
      [-2.4, -20.0, 0.75, -0.9, 6.7],
      [3.8, -18.6, 0.95, 1.6, 9.7],
    ];
    for (const [bx, by, sz, rot0, period] of runeSeeds) {
      const float = Math.sin((t / period) * Math.PI * 2) * 1.2;
      const spin = rot0 + Math.sin((t / (period * 1.31)) * Math.PI * 2) * 0.24;
      const alpha = 0.62 + Math.sin((t / (period * 0.83)) * Math.PI * 2) * 0.24;
      ctx.save();
      ctx.translate(bx, by + float);
      ctx.rotate(spin);
      ctx.scale(sz, sz);
      const runePath = (): void => {
        ctx.moveTo(0, -1.7);          /* 竖笔 */
        ctx.lineTo(0, 1.6);
        ctx.moveTo(-0.75, -0.85);     /* 横笔一 */
        ctx.lineTo(0.65, -1.02);
        ctx.moveTo(-0.55, 0.28);      /* 横笔二 */
        ctx.lineTo(0.8, 0.14);
        ctx.moveTo(0.55, 0.9);        /* 一撇 */
        ctx.lineTo(-0.5, 1.55);
      };
      /* ① 外发光：粗一圈的紫光（把黑字从暗影里抠出来） */
      ctx.save();
      ctx.shadowColor = `rgba(178,132,232,${(alpha * 0.95).toFixed(3)})`;
      ctx.shadowBlur = 4.0;
      ctx.beginPath();
      runePath();
      ctx.strokeStyle = `rgba(126,86,180,${(alpha * 0.45).toFixed(3)})`;
      ctx.lineWidth = 0.7;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
      /* ② 符文本体：黑色 */
      ctx.beginPath();
      runePath();
      ctx.strokeStyle = `rgba(8,3,18,${Math.min(1, alpha + 0.2).toFixed(3)})`;
      ctx.lineWidth = 0.44;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();
}

/* ───────────────────────────── 眷属 ───────────────────────────── */

/**
 * 眷属：**比后裔弱一层，和仆系基础数值相当**（100 血 / 攻 18）。
 *
 * 词条里最特殊的是「**归附**」——在场上待够就变成一名仆从。
 * 所以它是"候补"：**站得最规矩，暗影最少**。
 *
 * 暗影 3 条（作者：越靠近仙帝暗影越多，它最远）。
 */
export function paintKindred(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintHeir(ctx, opts, {
    robe: '#4c5260',
    head: 'hood',
    scale: 1.0,
    animated: false,
    /* 剑的红光：**地位越高越强**（眷属最弱） */
    swordGlow: 0.34,
    /*
     * ⚠️ 暗影必须**绕出人的轮廓**（2026-12-13 第一版）。
     *
     * 第一版三条都在身体范围内（x 在 -4.2~4.6，人宽 ±4.7），
     * 叠在衣服上只看到"肩上一点紫"，读成贴纸。
     *
     * **"缠"的关键是：先绕到外面去，再绕回来。**
     * 绕出去的那一段必须在轮廓之外（x 超过 ±5.5），
     * 玩家才看得出"这是缠在身上的东西"，而不是衣服的花纹。
     */
    strands: [
      /* 1. 从右肩绕到背后、再从左边绕出来（画在人后，露出一段在轮廓外） */
      [[4.4, -13.2], [6.6, -15.0], [4.0, -17.4], [-0.4, -16.0]],
      /* 2. 从左腰往后甩出去（画在人后，尾巴在轮廓外） */
      [[-3.6, -9.0], [-7.0, -10.4], [-6.4, -6.6], [-3.0, -5.0]],
      /* 3. 从右腰绕出左侧、在身前横过（画在人上，两端都在轮廓外） */
      [[6.0, -8.4], [3.0, -11.0], [-2.6, -12.4], [-6.2, -10.0]],
    ],
  });
}

/* ───────────────────────────── 后裔 ───────────────────────────── */

/**
 * 后裔：**比子嗣弱一层，会生出眷属**（130 血 / 攻 26）。
 *
 * 「传裔」每 3 回合生一个眷属——它有"家"的概念了。
 *
 * 暗影 5 条（比眷属多，比子嗣少）。
 */
export function paintDescendant(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintHeir(ctx, opts, {
    robe: '#5a5068',
    head: 'bare',
    scale: 1.02,
    animated: false,
    swordGlow: 0.62,
    strands: [
      /* 背后两条（绕得最远） */
      [[4.6, -13.4], [7.0, -16.0], [3.8, -18.4], [-1.0, -16.8]],
      [[-3.8, -9.2], [-7.4, -10.8], [-6.8, -6.4], [-3.2, -4.6]],
      /* 前面三条（横穿身体，两端在轮廓外） */
      [[6.2, -8.6], [3.2, -11.4], [-2.8, -12.8], [-6.4, -10.2]],
      [[5.4, -14.6], [2.0, -12.0], [-1.8, -14.0], [-5.0, -15.4]],
      [[-5.6, -8.0], [-2.2, -6.4], [2.0, -7.6], [5.2, -6.2]],
    ],
  });
}

/* ───────────────────────────── 子嗣 ───────────────────────────── */

/**
 * 子嗣：**全方位的强，会飞，会生后裔**（180 血 / 攻 40，`flight: true`）。
 *
 * **永久在空中**（不是不详那种"打完才飞"），所以血条会跟着抬高、
 * 阵营环投在下方——这些核心已经处理了，画笔只要脚下挂黑云。
 *
 * 暗影 8 条，几乎裹住——它是**最靠近仙帝**的那个（暗蚀 20，全包最高）。
 * 也是三件里**唯一有动效的**（顶点惯例）。
 */
export function paintOffspring(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintHeir(ctx, opts, {
    /* 袍子提亮：子嗣的暗影最多，如果袍子也深，人和影会糊成一片 */
    robe: '#6b6076',
    head: 'long',
    scale: 1.06,
    animated: true,
    /* 最强：红光拉满 + 符文 */
    swordGlow: 1.0,
    /*
     * ⚠️ **暗影多 ≠ 暗影浓**（2026-12-13 第一版）。
     *
     * 8 条全按 0.62 的浓度画，人整个被盖住，读成"一团紫色的影"——
     * 那就回到了"没有神志的怪物"，正是作者要避免的。
     *
     * **"人还看得见"是这一组不可破的底线**：先有人，才有"被缠着"。
     * 所以子嗣的暗影**条数最多、但每条最淡**（`strandsAlpha` 调低），
     * 读成"整个人被一圈一圈的烟裹住"，而不是"一团影"。
     */
    /*
     * ⚠️ **暗影条数改成和后裔一样（5 条）**（2026-12-13 第十版，
     *   作者：「子嗣周围的暗影条减少到和后裔一样，然后增加一些黑色符文
     *   飘在附近」）。
     *
     * 原来 8 条：三件靠"暗影多少"区分，但 8 条太密，子嗣读成"一团紫雾"，
     * **和另外两件反而分不出"谁更高级"**——都糊成一片了。
     *
     * 现在换一种区分法：
     *   · **暗影**：三件都是 5 条（不靠这个区分了）
     *   · **符文**：只有子嗣有（这是他"更高一级"的标志）
     *   · **剑的红光**：地位越高越强
     */
    strandsAlpha: 0.5,
    runes: true,
    strands: [
      /* 背后两条 */
      [[4.6, -13.4], [7.2, -16.6], [3.8, -18.6], [-1.0, -16.8]],
      [[-3.8, -9.2], [-7.6, -10.8], [-7.0, -6.4], [-3.2, -4.6]],
      /* 前面三条 */
      [[6.2, -8.6], [3.2, -11.4], [-2.8, -12.8], [-6.4, -10.2]],
      [[5.2, -14.8], [2.0, -12.0], [-1.8, -14.0], [-5.0, -15.4]],
      [[-5.6, -8.0], [-2.2, -6.4], [2.0, -7.6], [5.2, -6.2]],
    ],
  });
}
