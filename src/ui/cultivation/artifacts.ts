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
  /*
   * ⚠️ 剑身**必须是等宽的长条**，只在尖端那一段收窄。
   *
   * 第一版只给了四个点（尖 + 根两侧 + 根中心），从尖直接连到根部两侧——
   * 那画出来是一个**从尖到根越变越宽的三角**，也就是一把锥子。
   * 用户 2026-12-13：「青木剑现在看上去像青木锥，不太像剑。」
   *
   * 剑的形制是：**全长的 80% 都是等宽的**，最后 20% 收成一个尖。
   * 所以要点 5 个：尖端、尖后那个"收窄起点"的上下两点、根部的上下两点。
   */
  const taper = 3.2;                                  // 尖端收窄段占多长
  const sx = tx - ux * taper, sy = ty - uy * taper;   // 收窄起点
  poly(ctx, [
    [tx, ty],                                       // 尖
    [sx + nx * halfW, sy + ny * halfW],             // 收窄起点 + 法线
    [bx + nx * halfW, by + ny * halfW],             // 根 + 法线
    [bx - nx * halfW, by - ny * halfW],             // 根 - 法线
    [sx - nx * halfW, sy - ny * halfW],             // 收窄起点 - 法线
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
   * ── 镜子：一面**立起来的圆铜镜** ─────────────────────────────────
   *
   * 用户 2026-12-13 两轮：
   *   ①「看上去像寒水玉，不够平，有些圆润」 → 我压扁成一片
   *   ②「镜子太椭圆了，然后加个镜框，不然现在看着是椭圆形的光盘」
   *
   * 第一轮我理解错了方向：**"薄"不等于"扁"**。
   * 镜子薄是它的**厚度**（侧面看很薄），但正面看，它应该是一个**圆**。
   * 我把它压成 rx:ry = 10.4:4.4，那是"从侧面看一片薄片"，
   * 结果读成光盘——因为光盘也正是"一个很扁的椭圆"。
   *
   * 现在：**正面看接近圆**（ry 是 rx 的 0.82，只留一点倾斜的余地），
   * 厚度交给**镜框**去表达——一圈有明显宽度的金属环，
   * 外沿深、内沿亮、左上有一道高光。有框的圆才是"铜镜"，
   * 没框的圆是"月亮"，很扁的椭圆是"光盘"。
   */
  const rx = 9.6, ry = rx * 0.82;          // 接近圆，只略扁（0.82 是"斜抬起来一点"）
  const tilt = 0.1;                        // 几乎不转，让它是"正对着你的镜面"

  /*
   * ① 镜框：一圈**有宽度**的铜环（不是细边）。
   * 宽度靠"外椭圆填深色 + 内椭圆留出镜面"实现，框宽约 2.2。
   */
  ctx.beginPath();
  ctx.ellipse(0, hover, rx, ry, tilt, 0, Math.PI * 2);
  ctx.fillStyle = '#4e6b78';               // 铜框的中间调
  ctx.fill();
  ctx.strokeStyle = '#2c4450';             // 框的外沿（深）
  ctx.lineWidth = 1.1;
  ctx.stroke();

  /*
   * ② 框的**立体感**：左上受光的一弧 + 右下背光的一弧。
   * 没有这两弧，框就是一个色块，圆环还是读成"薄片"。
   */
  ctx.beginPath();
  ctx.ellipse(0, hover, rx * 0.955, ry * 0.955, tilt, Math.PI * 1.05, Math.PI * 1.6);
  ctx.strokeStyle = 'rgba(196, 236, 246, 0.8)';
  ctx.lineWidth = 2.0;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, hover, rx * 0.965, ry * 0.965, tilt, Math.PI * 0.08, Math.PI * 0.62);
  ctx.strokeStyle = 'rgba(32, 58, 70, 0.75)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // ③ 镜面：框里面的亮面（框宽 2.2，所以镜面取 0.78）
  ctx.beginPath();
  ctx.ellipse(0, hover, rx * 0.78, ry * 0.78, tilt, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(182, 230, 242, 0.96)';
  ctx.fill();
  // 镜面和框之间的内沿（一道深线，把面和框分开）
  ctx.beginPath();
  ctx.ellipse(0, hover, rx * 0.78, ry * 0.78, tilt, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(60, 100, 118, 0.85)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  /*
   * ④ 反光：两条**平行的直光带**（一宽一窄）。
   * 平板反光是直的——弧线立刻读成球面。这是"是不是镜子"的判据。
   * 用坐标变换进入镜面平面再画，偏移量天然在镜面上（不会画到外面）。
   */
  ctx.save();
  ctx.translate(0, hover);
  ctx.rotate(tilt);
  const a2 = rx * 0.78, b2 = ry * 0.78;
  /*
   * 反光带**偏下**一点（`oy` 从 -0.22 挪到 -0.36、0.14）：
   * 太居中的话，配合镜钮又是一只眼睛。偏下才像"天上的光打在镜面上"。
   */
  for (const [oy, w, al] of [[-b2 * 0.42, 3.2, 0.88], [b2 * 0.1, 1.7, 0.46]] as const) {
    const halfW2 = a2 * Math.sqrt(Math.max(0, 1 - (oy / b2) ** 2)) * 0.9;
    seg(ctx, -halfW2, oy, halfW2, oy, `rgba(250, 255, 255, ${al})`, w);
  }
  ctx.restore();

  /*
   * ⑤ 镜钮：**小而浅**。
   *
   * ⚠️ 第一版钮 2.1 宽、深色（#4a6570），配上面那道白色反光，
   * 整个镜子看起来是**一只眼睛**——深色钮是瞳孔、反光是眼白的高光。
   * 现在钮收到 1.4、颜色改成接近镜面的浅青（只在边缘压一道细线），
   * 它就成了"镜面上的一个小钮"，不会抢成瞳孔。
   */
  ctx.beginPath();
  ctx.ellipse(0, hover, 1.4, ry * 0.15, tilt, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(120, 178, 198, 0.9)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(58, 98, 116, 0.7)';
  ctx.lineWidth = 0.45;
  ctx.stroke();

  /*
   * ⑥ 镜光：从镜面往右上射出去的一道冷光（射程 4，它是远程的）。
   */
  seg(ctx, rx * 0.75, hover - ry * 1.1, rx * 1.5, hover - ry * 2.4,
    'rgba(198, 244, 255, 0.75)', 1.8);
  seg(ctx, rx * 1.5, hover - ry * 2.4, rx * 2.2, hover - ry * 3.4,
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
  levitation(ctx, { hover, aura: 13.0, color: 'rgba(226, 128, 62, 1)', shadowW: 6.0, shadowA: 0.28 });

  /*
   * ⚠️ 珠体要**小**，火要**大**。
   * 用户 2026-12-13：「赤炎珠现在看上去像赤炎球，太大了，可以小一些，
   * 让火焰光效大一些。」
   *
   * 第一版 r=6.4，珠子自己就占满了，火舌只是它边上一圈短刺——
   * 读起来是"一个橙球"而不是"一团烧着的火"。
   * 现在珠体 4.4，火舌拉到 2.1 倍半径，光晕也放大：
   * **火比珠大**，才像"珠在火里"而不是"球上画了花纹"。
   */
  const r = 4.4;

  /*
   * ① 火舌：先画一圈**不规则的火焰边**（在珠子外面）。
   * 用几个三角往外挑——正圆外面没有火舌的话，它就是个橙色球。
   */
  /*
   * ── 去掉火舌，改加强光效 ────────────────────────────────────────
   *
   * 用户 2026-12-13：「火舌看上去还是有些过度了，不如去掉，然后加强光效。」
   *
   * 火舌试过三版（宽三角→花瓣、细尖刺→星芒、集中向上→还是"刺太多"），
   * 到这个尺寸已经不可能画得"不像刺"了。**放弃火舌，改用光**——
   * 光的语言在这么小的尺寸下更成立：
   *
   *   ① 三层**同心光晕**（最外极淡、中间暖橙、内层亮黄）——
   *      层层收小就是"辐射"，不需要任何形状
   *   ② 珠体的**边缘发光**（一圈亮边，不是描边）
   *   ③ 四道**极短的暖光斜线**（比火舌短得多、也淡得多，
   *      只是让光看起来"在动"，不构成形状）
   *
   * 这一套里没有一样东西需要"认细节"，缩多小都还是"一团在发光的火"。
   */
  /*
   * ⚠️ 光晕**不能太大**。第一版最外圈 2.35 倍半径，把珠体整个包进一团雾里，
   * 在棋盘上读成"一小颗丸子在雾中"。现在收到 1.9，而且**每层都加浓**——
   * 光效要"亮"不是"大"。这是这一版和上一版最大的差别。
   */
  const glow = [
    [1.9, 'rgba(246, 158, 74, 0.18)'],
    [1.45, 'rgba(250, 180, 96, 0.30)'],
    [1.18, 'rgba(252, 210, 132, 0.42)'],
  ] as const;
  for (const [scale, color] of glow) {
    ctx.beginPath();
    ctx.arc(0, hover, r * scale, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  /*
   * ② 珠体：橙红的一团，**边缘发光**。
   * 注意是"一圈亮边"而不是深色描边——深描边会让它变成一颗"球"，
   * 亮边才让它是"一团火"（火是没有硬轮廓的）。
   */
  ctx.beginPath();
  ctx.arc(0, hover, r, 0, Math.PI * 2);
  ctx.fillStyle = '#e8883e';          // 比上一版亮一档，别让它在光晕里发暗
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, hover, r * 0.96, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(252, 196, 116, 0.85)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // ③ 内芯（亮黄，偏左上——和全扩展的光源一致）
  ctx.beginPath();
  ctx.arc(-r * 0.16, hover - r * 0.18, r * 0.66, 0, Math.PI * 2);
  ctx.fillStyle = '#f8c070';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-r * 0.22, hover - r * 0.24, r * 0.38, 0, Math.PI * 2);
  ctx.fillStyle = '#fdf0c4';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-r * 0.26, hover - r * 0.28, r * 0.18, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  /*
   * ④ **几道极短的暖光斜线**（不是火舌）。
   *
   * 区别在"长度"：火舌最短也有 1.7 倍半径，读成"刺"；
   * 这些只有 0.5~0.8 倍，而且很淡——它们不构成形状，
   * 只让光看起来**在动**。这是去掉火舌之后保留"火气"的办法。
   */
  for (const [a, len, w, al] of [
    [-1.05, 0.75, 1.4, 0.5], [-2.1, 0.62, 1.2, 0.4],
    [0.45, 0.58, 1.1, 0.34], [2.6, 0.5, 1.0, 0.3],
  ] as const) {
    seg(ctx, Math.cos(a) * r * 1.05, hover + Math.sin(a) * r * 1.05,
      Math.cos(a) * r * (1 + len), hover + Math.sin(a) * r * (1 + len),
      `rgba(252, 208, 140, ${al})`, w);
  }

  /*
   * ⑤ 外围的火星：几粒，绕在珠子外。
   * 让它看着是"活火"，而不是一颗橙色的珠子。
   */
  for (const [ax, ay, ar, aa] of [
    [-r * 2.6, -r * 1.7, 0.9, 0.75],
    [r * 2.4, -r * 2.1, 0.8, 0.68],
    [r * 2.7, r * 0.9, 0.65, 0.55],
    [-r * 2.2, r * 1.9, 0.6, 0.5],
    [r * 1.2, -r * 2.8, 0.5, 0.45],
  ] as const) {
    ctx.beginPath();
    ctx.arc(ax, hover + ay, ar, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(250, 200, 130, ${aa})`;
    ctx.fill();
  }

  /*
   * ⑥ 珠下一个"火核"的亮点（贴在本体底部），
   * 让珠子看起来是"烧着浮起来"的，不是被线吊着的。
   */
  ctx.beginPath();
  ctx.ellipse(0, hover + r * 0.72, r * 0.62, r * 0.24, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(248, 190, 120, 0.45)';
  ctx.fill();

  void m;
  ctx.restore();
}
