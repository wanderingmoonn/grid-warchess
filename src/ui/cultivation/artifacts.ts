/**
 * 修真扩展的**法器**：青木剑 / 玄石印 / 寒水镜 / 赤炎珠。
 *
 * ── 这一批是什么 ────────────────────────────────────────────────
 * 它们不是建筑，也不是摆件，而是 `category: 'combat'` 的**战斗单位**——
 * 会自己走、自己打，是"御使的法器"。所以它们的姿态是**悬浮**，而且**朝右**
 * （朝左由 `paintAngledUnit` 的 `scale(facing, 1)` 镜像）。
 *
 * 数值直接决定了四个应该长什么样，别照抄我以前的印象：
 *
 * | 法器 | 移动 | 攻击 | 护甲 | 血 | 射程 | 性格     |
 * |------|------|------|------|-----|------|----------|
 * | 青木剑 |  4   |  18  |  3   | 36  |  3   | 快、脆、锋|
 * | 玄石印 |  2   |  12  |  9   | 52  |  1   | 慢、厚、重|
 * | 寒水镜 |  2   |  16  |  3   | 30  |  4   | 最脆、最远|
 * | 赤炎珠 |  2   |  30  |  3   | 34  |  3   | 高攻、暴烈|
 *
 * 所以：剑要**锐**（细长 + 拖尾），印要**沉**（矮、宽、影子黑），
 * 镜要**薄**（一片、反光），珠要**烈**（外圈火）。
 *
 * ── 三条尺寸规矩（见 docs 第 8 条）──────────────────────────────
 * ① **半格大**：一格是半宽 18.7 / 半高 12.2，法器主体只能占 10~14
 * ② **不要细节**：不画剑脊上的缠绳、不画印章的篆字、不画镜面的纹样——
 *    一格大小画上去就是一团墨点。**整体轮廓能读**就够了
 * ③ **共用一套**：都悬浮（离地 + 下有小影）、都带同色光晕、都朝右。
 *    这样它们才是一"套"法器，而不是四件不相干的东西
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { poly, seg, shade } from './parts.ts';
import { getSpiritMat, SPIRIT_EDGE } from './buildings.ts';

const EDGE = SPIRIT_EDGE;

/**
 * 法器的**共用底盘**：悬浮高度、投影、光晕。
 *
 * 四件都必须画这三样，否则它们会显得"贴在地上"，和建筑混在一起。
 * 这是"一套"的唯一来源——四个形状不同，但悬浮的姿态必须一模一样。
 *
 * @param hover  悬浮高度（离地多少，负数往上）
 * @param aura   光晕半径
 * @param color  本体色（光晕从它推出来）
 * @param shadowW 地面影子的半宽（越重的法器影子越大越黑）
 */
function levitation(
  ctx: CanvasRenderingContext2D,
  o: { hover: number; aura: number; color: string; shadowW: number; shadowA: number },
): void {
  /*
   * ① 地面投影：**小而实**，而且要压在地面高度（y≈0），不在本体下方。
   * 悬浮的证据全靠它——影子离本体越远，越显得本体高。
   */
  ctx.beginPath();
  ctx.ellipse(0, 0.6, o.shadowW, o.shadowW * 0.42, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(26, 21, 15, ${o.shadowA})`;
  ctx.fill();

  /*
   * ② 光晕：一圈很淡的同色，画在本体后面。
   * 不用径向渐变（在这个尺寸下看不出来还费），两层椭圆叠加就够。
   */
  ctx.beginPath();
  ctx.ellipse(0, o.hover, o.aura, o.aura * 0.82, 0, 0, Math.PI * 2);
  ctx.fillStyle = o.color;
  ctx.globalAlpha = 0.13;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.ellipse(0, o.hover, o.aura * 0.66, o.aura * 0.56, 0, 0, Math.PI * 2);
  ctx.fillStyle = o.color;
  ctx.globalAlpha = 0.16;
  ctx.fill();
  ctx.globalAlpha = 1;

  /*
   * ③ 悬丝/气流：从本体往下两条极淡的线，接到地面影子附近。
   * 这是"它浮着"的第二重证据（只有影子的话，像画在地上的一团墨）。
   */
  seg(ctx, -o.shadowW * 0.32, 0.2, -o.shadowW * 0.16, o.hover + o.aura * 0.4,
    'rgba(190, 232, 222, 0.22)', 0.5);
  seg(ctx, o.shadowW * 0.32, 0.2, o.shadowW * 0.16, o.hover + o.aura * 0.4,
    'rgba(190, 232, 222, 0.22)', 0.5);
}

/* ═══════════════════════ 1. 青木剑 ═══════════════════════ */

/**
 * 青木剑：**一柄悬空的细剑**，剑尖朝右上。
 *
 * 它移动 4、射程 3，是四件里最快最灵的一件——所以形状要**细长、上飘**。
 *
 * ⚠️ 第一版把剑身画成一个手算的四边形，四个点没沿剑身方向对齐，
 * 出来是**一根歪木棍**。剑这种东西只有一种画法：
 * 先定"从柄到尖"的方向，四个角**全部由这个方向推出来**（用垂直法线），
 * 这样它天然是直的。
 *
 * 识别点：**细长 + 拖尾**。不画剑脊、不画缠绳。
 */
export function paintArtifactWood(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  ctx.scale(opts.facing, 1);

  const hover = -13.5;

  /*
   * 剑身的方向：**从柄到尖**。所有点都用它推，别手算坐标。
   */
  /*
   * ⚠️ 整盘视角下剑几乎看不见（第一版 halfW 1.15、长 12）。
   * 棋盘上每一件只有十几个像素，剑这种细长的形状天生吃亏——
   * 所以剑必须比别人粗，才和别人一样显眼。现在 halfW 2.0、长 15。
   */
  const bx = 2.4, by = hover + 3.4;        // 剑身根部
  const tx = 13.6, ty = hover - 7.4;       // 剑尖
  const dx = tx - bx, dy = ty - by;
  const len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len;      // 单位方向
  const nx = -uy, ny = ux;                 // 法线（垂直于剑身）

  const halfW = 2.0;                       // 剑身半宽（比合理值粗，否则一格看不见）

  levitation(ctx, { hover, aura: 10.5, color: 'rgba(126, 196, 150, 1)', shadowW: 6.2, shadowA: 0.26 });

  /*
   * 剑气拖尾：三道的方向**和剑身一致**（从柄往后延伸），
   * 只是越来越细、越来越淡。方向不对就成了三条无关的斜线。
   */
  for (const [back, off, w, a] of [
    [1.0, 0.0, 2.0, 0.5],
    [0.62, 2.0, 1.4, 0.34],
    [1.5, -1.6, 1.2, 0.26],
  ] as const) {
    const sx = bx - ux * back * 3.0 + nx * off;
    const sy = by - uy * back * 3.0 + ny * off;
    seg(ctx, sx, sy, sx - ux * 11.0 + nx * off * 0.4, sy - uy * 11.0 + ny * off * 0.4,
      `rgba(150, 218, 172, ${a})`, w);
  }

  /*
   * 剑身：**一个细长的四边形**——从尖到根，两侧各按法线展开半宽。
   * 尖端收成一点（不是一条边），这才是刃。
   */
  poly(ctx, [
    [tx, ty],                                     // 尖
    [bx + nx * halfW, by + ny * halfW],           // 根 + 法线
    [bx - ux * 0.6, by - uy * 0.6],               // 根中心（往里凹一点，做出"格"的位置）
    [bx - nx * halfW, by - ny * halfW],           // 根 - 法线
  ], '#a8d8b4', EDGE, 0.55);

  // 剑脊的高光：沿中轴一条白线（从根到尖）
  seg(ctx, bx + ux * 0.5, by + uy * 0.5, tx - ux * 0.8, ty - uy * 0.8,
    'rgba(244, 255, 246, 0.92)', 0.65);

  /*
   * 剑格：**垂直于剑身**的一道横（不是水平的，要跟着剑身转）。
   * 第一版画成水平的一坨，所以整柄剑看着是歪的。
   */
  const gx = bx - ux * 1.0, gy = by - uy * 1.0;
  poly(ctx, [
    [gx + nx * 3.6, gy + ny * 3.6],
    [gx + nx * 2.8 + ux * 1.8, gy + ny * 2.8 + uy * 1.8],
    [gx - nx * 2.8 + ux * 1.8, gy - ny * 2.8 + uy * 1.8],
    [gx - nx * 3.6, gy - ny * 3.6],
  ], m.woodMid, EDGE, 0.45);

  // 剑柄：沿剑身反方向一小段
  const hx0 = gx - ux * 0.6, hy0 = gy - uy * 0.6;
  seg(ctx, hx0, hy0, hx0 - ux * 3.6, hy0 - uy * 3.6, m.woodDark, 1.5);
  // 剑首
  ctx.beginPath();
  ctx.ellipse(hx0 - ux * 4.0, hy0 - uy * 4.0, 1.2, 0.85, Math.atan2(uy, ux), 0, Math.PI * 2);
  ctx.fillStyle = m.jadeMid;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.4;
  ctx.stroke();

  ctx.restore();
}

/* ═══════════════════════ 2. 玄石印 ═══════════════════════ */

/**
 * 玄石印：**一方悬空的大印**，印面朝下（随时要砸下去）。
 *
 * 它护甲 9、血 52、移动 2、射程 1——四件里最厚最慢的一件。
 * 所以形状要**矮、宽、重**：印身是一个敦实的方块，压着印纽，
 * 影子是四个里最大最黑的。**不要让它看起来能飞**，它该像被硬抬起来的。
 *
 * 识别点：**方正 + 厚重 + 大影子**。
 */
export function paintArtifactStone(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  /*
   * 印是**玄石**（深色），不借建筑的"白石"材质——那会让它看起来像一块墙基。
   * 所以这一件不用 `getSpiritMat()`，颜色全部自带。
   */
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  ctx.scale(opts.facing, 1);

  const hover = -10.5;
  // 影子最大最黑：这是"重"的第一语言
  levitation(ctx, { hover, aura: 9.0, color: 'rgba(150, 132, 108, 1)', shadowW: 8.4, shadowA: 0.36 });

  /*
   * 印身：一个**等轴测的方块**（前左受光 / 前右背光 / 顶面）。
   * 印的特点就是"方"——不要圆角，不要收腰。
   */
  /*
   * ⚠️ 印**必须是扁的**：宽 > 高。第一版 8.0 宽 / 8.4 高，
   * 出来是一个**方箱子**，谁也看不出是印。
   * 真印的形制就是"一块扁方的石头"，高只有宽的一半多一点。
   * 现在 9.6 宽 / 6.0 深 / 5.6 高 —— 扁了，但顶面还够大（顶面大才像"印"）。
   */
  const hw = 11.0, hd = 6.9, hh = 6.2;
  const topY = hover - hh * 0.35;
  // 前左立面
  poly(ctx, [[-hw, hover], [0, hover + hd], [0, hover + hd - hh], [-hw, hover - hh]],
    '#8e8478', EDGE, 0.55);
  // 前右立面
  poly(ctx, [[0, hover + hd], [hw, hover], [hw, hover - hh], [0, hover + hd - hh]],
    '#6f665c', EDGE, 0.55);
  // 顶面
  poly(ctx, [[-hw, hover - hh], [0, hover + hd - hh], [hw, hover - hh], [0, hover - hd - hh]],
    '#a49a8c', EDGE, 0.55);
  poly(ctx, [[-hw, hover - hh], [0, hover + hd - hh], [0, hover - hd - hh]], '#b0a698');
  void topY;

  /*
   * 印面的一道阴刻边（在底部那圈，证明"这是印，要盖下去"）。
   * 只画底边一圈，不画字——字在这个尺寸是墨点。
   */
  seg(ctx, -hw + 1.0, hover - 0.6, 0, hover + hd - 0.6, shade('#8e8478', -0.3), 1.0);
  seg(ctx, 0, hover + hd - 0.6, hw - 1.0, hover - 0.6, shade('#6f665c', -0.3), 1.0);

  /*
   * 印纽：顶上一个**兽形钮**（简化成一个梯形 + 两个角）。
   * 真印的钮是螭虎/龟，一格大小只能给"有个凸起的把"这个意思。
   */
  const ny = hover - hh;
  // 钮身（矮矮的一段，压在顶面上）
  poly(ctx, [[-3.0, ny], [3.0, ny - 0.8], [2.2, ny - 3.4], [-2.2, ny - 3.4]],
    '#9a9082', EDGE, 0.5);
  // 钮顶（一个小菱形台面，证明"钮是个实体"）
  poly(ctx, [[-2.2, ny - 3.4], [0, ny - 4.4], [2.2, ny - 3.4], [0, ny - 2.4]],
    '#aa9e8e', EDGE, 0.4);
  // 钮上两个小角（读成"兽钮"）
  for (const sgn of [-1, 1] as const) {
    poly(ctx, [
      [sgn * 1.6, ny - 3.6], [sgn * 2.8, ny - 5.2], [sgn * 0.9, ny - 4.4],
    ], '#8a8072', EDGE, 0.35);
  }

  // 印身腰上一道箍（石头印常有）
  seg(ctx, -hw + 0.5, hover - hh * 0.45, 0, hover + hd - hh * 0.45, shade('#8e8478', -0.18), 0.6);
  seg(ctx, 0, hover + hd - hh * 0.45, hw - 0.5, hover - hh * 0.45, shade('#6f665c', -0.18), 0.6);

  /*
   * 印下的**一点土气**（它砸下去会震地，悬着的时候脚底有尘）。
   * 这一笔让"重"更具体，也是它和青木剑最大的区别。
   */
  for (const [dx, a] of [[-3.0, 0.3], [1.4, 0.24], [4.2, 0.18]] as const) {
    ctx.beginPath();
    ctx.ellipse(dx, -1.2, 2.2, 0.7, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(140, 120, 96, ${a})`;
    ctx.fill();
  }

  ctx.restore();
}

/* ═══════════════════════ 3. 寒水镜 ═══════════════════════ */

/**
 * 寒水镜：**一面悬空的圆镜**，镜面斜朝右上。
 *
 * 它射程 4（四件最远）、血 30（最脆）——所以它该**离得远、站得薄**。
 * 形状是一个**很薄的圆盘**（不是球），斜着立起来，光从镜头照出去。
 *
 * 识别点：**薄圆 + 一道冷光**。
 */
export function paintArtifactWater(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  /*
   * 镜是**铜框 + 水镜面**，比宗门那套白石材质冷得多。颜色自带，不借 `getSpiritMat()`。
   */
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  ctx.scale(opts.facing, 1);

  const hover = -14.0;
  levitation(ctx, { hover, aura: 9.6, color: 'rgba(120, 190, 214, 1)', shadowW: 5.4, shadowA: 0.22 });

  /*
   * ⚠️ 镜子不能只画一个亮蓝椭圆——那是**盘子**。
   *
   * 第一版就是这样：一圈半透明蓝 + 两道更淡的蓝线，出来读成"一个蓝盘子"。
   * 铜镜的特征是**框和面是两种东西**：
   *   外圈一道**深色的厚框**（铜的，比镜面暗很多）
   *   里面才是**亮的镜面**
   * 有这道明暗差，"镜子"才成立。所以这一版先把框画厚、画深。
   *
   * 另外镜子要**斜着立起来**（不是躺平）：`tilt` 给 0.42 弧度，
   * 让它一眼看出来是"举起对着敌人"的。
   */
  const rx = 9.8, ry = 6.0;
  const tilt = 0.42;

  // ① 镜框：一个更厚的椭圆，深铜色（**先画，垫在底下，露出外圈**）
  ctx.beginPath();
  ctx.ellipse(0, hover, rx, ry, tilt, 0, Math.PI * 2);
  ctx.fillStyle = '#4a6270';
  ctx.fill();
  ctx.strokeStyle = '#33505c';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // ② 镜面：小一圈的亮椭圆（框就露出来了）
  ctx.beginPath();
  ctx.ellipse(0, hover, rx * 0.82, ry * 0.78, tilt, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(158, 214, 230, 0.92)';
  ctx.fill();

  /*
   * ③ 镜面的深浅：右下暗一块（球面感）。
   * 镜面是**凹面**，所以一半亮一半暗，这是它和"平板"最大的区别。
   */
  ctx.beginPath();
  ctx.ellipse(rx * 0.18, hover + ry * 0.16, rx * 0.6, ry * 0.56, tilt, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(86, 148, 168, 0.55)';
  ctx.fill();

  /*
   * ④ 反光：**一道很粗的白色斜弧**（不是细线）。
   * 细线像裂痕，粗弧才像"光在镜面上"。
   */
  ctx.beginPath();
  ctx.ellipse(-rx * 0.1, hover - ry * 0.1, rx * 0.58, ry * 0.54, tilt, Math.PI * 1.08, Math.PI * 1.74);
  ctx.strokeStyle = 'rgba(244, 255, 255, 0.95)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  /*
   * ⑤ 镜钮：**正中心**一个小圆（铜镜背面的钮，从正面看是中心那个点）。
   * 放在中心才像"镜"，放边上就像"盘子上有个把手"。
   */
  ctx.beginPath();
  ctx.ellipse(0, hover, 1.7, 1.2, tilt, 0, Math.PI * 2);
  ctx.fillStyle = '#5c7a88';
  ctx.fill();
  ctx.strokeStyle = '#33505c';
  ctx.lineWidth = 0.5;
  ctx.stroke();

  /*
   * ⑥ 镜光：从镜面往右上射出去的一道**冷光**（它射程 4，是远程的）。
   * 画成两段（近段实、远段虚），才像"射出去"而不是"贴了一条线"。
   */
  seg(ctx, rx * 0.7, hover - ry * 0.8, rx * 1.5, hover - ry * 2.0,
    'rgba(198, 244, 255, 0.75)', 1.8);
  seg(ctx, rx * 1.5, hover - ry * 2.0, rx * 2.2, hover - ry * 2.9,
    'rgba(214, 250, 255, 0.35)', 1.1);

  /*
   * ⑦ 镜下的流苏（一小段，说明它是"持"的法器，不是天上的云）。
   */
  seg(ctx, 0, hover + ry * 0.9, -0.8, hover + ry * 0.9 + 4.6,
    'rgba(150, 200, 214, 0.75)', 0.8);
  ctx.beginPath();
  ctx.ellipse(-0.8, hover + ry * 0.9 + 5.0, 0.9, 0.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(160, 210, 224, 0.8)';
  ctx.fill();

  ctx.restore();
}

/* ═══════════════════════ 4. 赤炎珠 ═══════════════════════ */

/**
 * 赤炎珠：**一颗悬空的火珠**，外面裹着一圈烧起来的火。
 *
 * 它攻击 30（四件最高）、血 34、射程 3——纯输出。
 * 所以形状要**圆、要发光、要烧**：内芯白亮，外圈橙红，边缘有火舌。
 *
 * 识别点：**圆 + 火**。这是四件里唯一"看起来危险"的。
 */
export function paintArtifactFire(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  ctx.scale(opts.facing, 1);

  const hover = -13.0;
  levitation(ctx, { hover, aura: 10.0, color: 'rgba(226, 128, 62, 1)', shadowW: 6.0, shadowA: 0.28 });

  const r = 6.4;

  /*
   * ① 火舌：先画一圈**不规则的火焰边**（在珠子外面）。
   * 用几个三角往外挑——正圆外面没有火舌的话，它就是个橙色球。
   */
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    const len = r * (1.45 + (i % 3) * 0.22);
    const spread = 0.34;
    poly(ctx, [
      [Math.cos(a - spread) * r * 0.92, hover + Math.sin(a - spread) * r * 0.92],
      [Math.cos(a) * len, hover + Math.sin(a) * len],
      [Math.cos(a + spread) * r * 0.92, hover + Math.sin(a + spread) * r * 0.92],
    ], 'rgba(232, 128, 58, 0.55)', 'rgba(200, 96, 40, 0.5)', 0.35);
  }

  // ② 珠体（橙红）
  ctx.beginPath();
  ctx.arc(0, hover, r, 0, Math.PI * 2);
  ctx.fillStyle = '#d8763a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(150, 72, 28, 0.85)';
  ctx.lineWidth = 0.55;
  ctx.stroke();

  // ③ 内芯（亮黄，偏左上——和全扩展的光源一致）
  ctx.beginPath();
  ctx.arc(-r * 0.2, hover - r * 0.22, r * 0.58, 0, Math.PI * 2);
  ctx.fillStyle = '#f2b45c';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-r * 0.28, hover - r * 0.3, r * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = '#fdf0c4';
  ctx.fill();

  /*
   * ④ 外围的火星：四粒，绕在珠子外。
   * 让它看着是"活火"，而不是一颗橙色的珠子。火珠和赤炎珠的区别就在这。
   */
  for (const [ax, ay, ar, aa] of [
    [-r * 1.9, -r * 1.2, 0.85, 0.8],
    [r * 1.7, -r * 1.5, 0.7, 0.7],
    [r * 1.9, r * 0.6, 0.6, 0.6],
    [-r * 1.6, r * 1.3, 0.5, 0.5],
  ] as const) {
    ctx.beginPath();
    ctx.arc(ax, hover + ay, ar, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(250, 200, 130, ${aa})`;
    ctx.fill();
  }

  /*
   * ⑤ 珠下一个"火核"的亮点（贴在本体底部），
   * 让珠子看起来是"烧着浮起来"的，不是被线吊着的。
   */
  ctx.beginPath();
  ctx.ellipse(0, hover + r * 0.72, r * 0.62, r * 0.24, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(248, 190, 120, 0.45)';
  ctx.fill();

  void m;
  ctx.restore();
}
