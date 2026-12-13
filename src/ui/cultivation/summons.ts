/**
 * 修真扩展的**法术召唤物**：替劫灵身 / 化身 / 众妙之门 / 魂灯。
 *
 * ── 这一批的共同点 ──────────────────────────────────────────────
 * 四个都是 `summonedOnly: true`、`cost: 0`——**不是造出来的，是法术变出来的**。
 * 所以它们在画法上必须有一层"共同语言"，让玩家一眼看出"这不是造物"：
 *
 *   · 都有一点**半透明**（`globalAlpha`），不像实物那么实
 *   · 都有**发光**的部分（灵核 / 门内的光 / 魂火）
 *   · 描边比实物淡一档（**灵体没有硬轮廓**）
 *
 * 这一层共同语言比四个各自的形状更重要——四个形状完全不同
 * （两个人形、一道门、一盏灯），靠"半透明 + 发光 + 淡描边"才成一套。
 *
 * ── 四件的性格（数值给的）──────────────────────────────────────
 *
 * | 单位 | 类别 | 数值 | 画法方向 |
 * |---|---|---|---|
 * | 替劫灵身 | combat | **移 0 / 攻 0** / 甲 3 / 血 50 | 不能动不能打的**肉盾**，是个空壳 |
 * | 化身 | combat | 移 3 / 攻 10 / 甲 3 / 血 30 | 能动能打的**分身**，半透明的修士 |
 * | 众妙之门 | building | 甲 4 / 血 60 / 视野 4 | **一道门**：框 + 框里的光 |
 * | 魂灯 | building | 甲 2 / 血 40 / 视野 4 | **一盏灯**：柱子 + 青白色的魂火 |
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { getAngledUnitTeamPalette } from '../angled-units.ts';
import { BODY, poly, seg, shade, drawLegs, drawHead, drawRobedBody } from './parts.ts';
import { SPIRIT_EDGE } from './buildings.ts';

const EDGE = SPIRIT_EDGE;
const LEAN = 0.5;
const SKIN_LIT = '#e8d3ba';
const SKIN_SHADE = '#cbb195';

/**
 * 灵体的淡描边。
 *
 * 灵体没有硬轮廓——用 `SPIRIT_EDGE` 会画出一个"实体"的边。
 * 这里换成一档更淡的青灰，是四件召唤物"不像造物"的第一条依据。
 */
const GHOST_EDGE = 'rgba(120, 170, 168, 0.55)';

/** 阵营环（四件都要，引擎只给内置画笔画） */
function teamRing(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const pal = getAngledUnitTeamPalette(opts.owner, opts.dim);
  const rx = opts.selected || opts.target ? 11.0 : 9.8;
  const ry = opts.selected || opts.target ? 4.6 : 4.2;
  ctx.beginPath();
  ctx.ellipse(0, 0.5, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = opts.selected
    ? 'rgba(210, 236, 248, 0.58)'
    : opts.target
      ? 'rgba(248, 224, 214, 0.58)'
      : pal.ringFill;
  ctx.fill();
  ctx.strokeStyle = opts.selected ? '#1f6c96' : opts.target ? '#c4322b' : pal.ring;
  ctx.lineWidth = opts.selected || opts.target ? 1.75 : 1.05;
  ctx.stroke();
}

/* ═══════════════════════ 1. 替劫灵身 ═══════════════════════ */

/**
 * 替劫灵身：**一个空的道袍**，里面没有人。
 *
 * 它移动 0、攻击 0，是纯粹的肉盾——专门用来"替主人挨那一下"。
 *
 * ⚠️ 最容易犯的错是**画成一个站着发呆的修士**。
 * 那样玩家会以为它只是个不能动的兵，读不出"替身"。
 *
 * 正确的做法是让它**看得出是空的**：
 *   · 袍子是实心的（有褶皱、有厚度）
 *   · **里面没有身体**——不画手、不画腿的轮廓，只有一点灵核的光
 *   · 头是一个**极淡的光团**，不画五官（有脸就成人了）
 *   · 领口里面透出光（从"人应该在的地方"往上照）
 */
export function paintLingShen(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  teamRing(ctx, opts);

  ctx.save();
  ctx.scale(opts.facing, 1);

  const top = BODY.chest;
  const headY = BODY.headY;

  // 落地投影：灵体的影子**比实物淡**（半透明的东西不该投实心的影）
  ctx.fillStyle = 'rgba(26, 22, 16, 0.18)';
  ctx.beginPath();
  ctx.ellipse(1.0, 0.5, 4.2, 1.6, 0.12, 0, Math.PI * 2);
  ctx.fill();

  /*
   * ① 袍子底下**先透一层光**。
   * 从袍子内部往外照——这是"里面是空的"最直接的证据。
   * 因为画在袍子之前，所以光会从袍子边缘"漏"出来一点。
   */
  ctx.beginPath();
  ctx.ellipse(0, BODY.waist + 1.0, 7.4, 9.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(150, 226, 218, 0.3)';
  ctx.fill();

  /*
   * ② 袍身：**用实心的画法**（`drawRobedBody`），但整层半透明。
   * 半透明的袍子 + 里面有光 = "一件空壳立在那儿"。
   */
  const robe = '#8fb8b6';
  drawLegs(ctx, shade(robe, -0.42), shade(robe, -0.2), GHOST_EDGE, 1.0);
  drawRobedBody(ctx, robe, GHOST_EDGE, { air: false, ghost: true, top, lean: LEAN });

  /*
   * ③ 胸口**灵核**：一颗悬在袍子里的光点。
   * 这是"替劫"的着力点——劫难打过来，是被这颗核吃掉的。
   */
  const coreY = BODY.chest + 3.0;
  ctx.beginPath();
  ctx.ellipse(LEAN, coreY, 4.0, 4.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(178, 240, 232, 0.4)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(LEAN, coreY, 1.9, 2.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(226, 254, 248, 0.95)';
  ctx.fill();
  // 核外面转着的一小圈（"这颗核是活的")
  ctx.beginPath();
  ctx.ellipse(LEAN, coreY, 5.4, 3.0, 0.3, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(196, 250, 242, 0.5)';
  ctx.lineWidth = 0.5;
  ctx.stroke();

  /*
   * ④ 头：**一团极淡的光**，不画五官。
   *
   * 有脸就成"人"了，没有脸才像"灵"。但也不能完全空——
   * 空脖子会像"被砍了头"。所以画一个浅色的圆 + 光晕，
   * 位置就是头的位置。
   */
  ctx.beginPath();
  ctx.ellipse(LEAN * 1.1, headY, 4.6, 5.0, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(170, 232, 226, 0.42)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(LEAN * 1.1, headY, 3.0, 3.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(214, 250, 244, 0.7)';
  ctx.fill();

  /*
   * ⑤ 领口往上透的一道气（头下面连到胸口，说明这团光是从袍子里升上去的）
   */
  seg(ctx, LEAN, headY + 4.4, LEAN, coreY - 2.6, 'rgba(198, 248, 240, 0.32)', 2.2);

  ctx.restore();
  ctx.restore();
}

/* ═══════════════════════ 2. 化身 ═══════════════════════ */

/**
 * 化身：**半透明的修士**，能动能打。
 *
 * 和替劫灵身的区别（两个都是人形，必须拉开）：
 *   · 灵身是**空的**（没有脸、没有手，胸口一颗核）
 *   · 化身是**完整的修士**（有头有脸有手），只是**整层半透 + 边缘虚**
 *
 * 另外化身要有"正在成形"的感觉：身后错开一道更淡的重影，
 * 让它看着是"刚变出来、还没完全凝实"。
 */
export function paintClone(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  teamRing(ctx, opts);

  ctx.save();
  ctx.scale(opts.facing, 1);

  const top = BODY.chest;
  const headY = BODY.headY;

  ctx.fillStyle = 'rgba(26, 22, 16, 0.16)';
  ctx.beginPath();
  ctx.ellipse(1.0, 0.5, 4.4, 1.7, 0.12, 0, Math.PI * 2);
  ctx.fill();

  /*
   * ① **重影**：一套更淡、错开一点的轮廓，画在主形之后。
   * 这是"没凝实"的唯一表达方式——两个重叠的轮廓天然读成"在抖"。
   */
  ctx.save();
  ctx.globalAlpha = 0.34;
  ctx.translate(-1.6, 0.5);
  const ghostRobe = '#a9c8c6';
  drawRobedBody(ctx, ghostRobe, 'rgba(150, 200, 196, 0.4)', {
    air: false, ghost: true, top, lean: LEAN,
  });
  drawHead(ctx, LEAN * 1.1, headY, '#d8e8e4', '#bcd2ce', 'rgba(150, 200, 196, 0.4)');
  ctx.restore();

  /*
   * ② 本体：**完整的修士**，整层半透明。
   */
  ctx.save();
  ctx.globalAlpha = 0.72;
  const robe = '#9dc2be';
  drawLegs(ctx, shade(robe, -0.4), shade(robe, -0.18), GHOST_EDGE, 1.05);
  drawRobedBody(ctx, robe, GHOST_EDGE, { air: false, ghost: true, top, lean: LEAN });
  // 头 + 一点五官的意思（不是空白——化身是有脸的）
  ctx.save();
  ctx.translate(LEAN * 1.1, 0);
  drawHead(ctx, 0, headY, SKIN_LIT, SKIN_SHADE, GHOST_EDGE);
  // 一撮束起的发（化身的"人样"全靠这几笔）
  poly(ctx, [
    [-1.7, headY - 1.4], [-1.5, headY - 2.5], [0.2, headY - 2.8],
    [1.5, headY - 1.8], [1.35, headY - 1.0], [-1.7, headY - 0.9],
  ], 'rgba(70, 82, 80, 0.75)', GHOST_EDGE, 0.35);
  ctx.restore();
  ctx.restore();

  /*
   * ③ 手：**一只抬起的手**（化身的姿态要"在做点什么"，不是站着发呆）。
   */
  ctx.save();
  ctx.globalAlpha = 0.72;
  const hx = 4.2, hy = BODY.chest + 2.4;
  seg(ctx, 2.6 + LEAN, BODY.chest - 1.0, hx, hy, shade('#9dc2be', -0.3), 1.5);
  poly(ctx, [
    [hx - 0.6, hy - 0.5], [hx + 0.75, hy - 0.3],
    [hx + 0.7, hy + 0.85], [hx - 0.55, hy + 0.75],
  ], SKIN_LIT, GHOST_EDGE, 0.4);
  ctx.restore();

  /*
   * ④ 脚下一圈**出生的光**（从地上冒出来的那种），说明它是变出来的。
   */
  ctx.beginPath();
  ctx.ellipse(0, 0.8, 8.0, 3.2, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(186, 244, 236, 0.5)';
  ctx.lineWidth = 0.6;
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}

/* ═══════════════════════ 3. 众妙之门 ═══════════════════════ */

/**
 * 众妙之门：**一座门楼**，门里是深不见底的光。
 *
 * ── 用户 2026-12-13：「太窄了，不像个门，像个安检框，而且也不够中式。」──
 *
 * 第一版是**两根直柱 + 一道横梁**——那是现代门框的结构，所以读成安检门。
 * 两个错都出在同一处：**缺了中式的做法**。
 *
 * 中式的门（牌坊 / 门楼）有四个东西是现代门框没有的，缺一个就不像：
 *
 *   ① **柱有收分**：下粗上细。直上直下的柱子是水泥柱，收分的才是木柱石柱。
 *   ② **雀替**：柱子和横梁之间那两块**斜撑/托木**，中式特有。
 *      它的作用是让"柱"和"梁"看起来是**长在一起**的，而不是两根柱子顶一块板。
 *   ③ **斗拱**：柱头上一层一层的托块（简化成两三道横线 + 几个小方块）。
 *   ④ **小屋顶**：门楼顶上一定有顶。没有顶的门叫"框"。
 *      这里直接用宗门系列那个 `hipRoof`，只把尺寸给到门楼那么大。
 *
 * 还有"太窄"：第一版门内半宽 5.2、总宽才 14，高度却有 22——
 * 宽高比 0.64 是"瘦长"，而瘦长的框正好是安检门的形状。
 * 现在门内半宽 6.6、柱宽 2.2，总宽约 17.6，宽高比 0.8——这才是门的比例。
 */
export function paintMiaoMen(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  teamRing(ctx, opts);

  ctx.save();
  ctx.scale(opts.facing, 1);

  ctx.fillStyle = 'rgba(26, 22, 16, 0.24)';
  ctx.beginPath();
  ctx.ellipse(1.0, 0.5, 8.2, 3.0, 0.1, 0, Math.PI * 2);
  ctx.fill();

  /*
   * 尺寸（比第一版宽得多）
   *   gW   门内半宽 6.6
   *   colW 柱宽 2.2
   *   gTop 门内顶 -21.0
   */
  const gW = 7.6;
  const colW = 2.2;
  const gTop = -21.0;
  const gBot = -1.0;

  /*
   * ① **门内是"暗"**，不是"亮"。
   *
   * ⚠️ 第一版把门内画成三层渐亮的光柱——实机是一块**亮蓝色的板**，
   * 读成玻璃窗，完全不"玄"。
   *
   * "众妙之门"该是**通向未知**：门内是深色的、看不到底的，
   * 里面才浮着星和一点光。亮的是门框和屋顶（石头），
   * 暗的是门里——这个明暗关系反过来，门才有纵深。
   *
   * 门内的层次：先一层深色底 → 中间一道竖直的雾光（不是整块）→ 星点。
   */
  // 门内的深底（比周围草地暗得多，这是"洞"）
  poly(ctx, [
    [-gW, gBot], [gW, gBot],
    [gW * 0.95, gTop], [-gW * 0.95, gTop],
  ], '#1b2830', 'none');
  // 底边上稍微亮一点（门外地面的光反进洞里）
  poly(ctx, [
    [-gW, gBot], [gW, gBot],
    [gW * 0.9, gBot - 5.0], [-gW * 0.9, gBot - 5.0],
  ], 'rgba(120, 170, 178, 0.22)', 'none');
  // 中间一道竖直的雾光（很窄，不是整块面板）
  poly(ctx, [
    [-gW * 0.34, gBot], [gW * 0.34, gBot],
    [gW * 0.2, gTop + 3.0], [-gW * 0.2, gTop + 3.0],
  ], 'rgba(170, 226, 226, 0.16)', 'none');
  // 星（在暗底上才亮得出来；位置不对称，才不像装饰）
  for (const [sx, sy, sr] of [
    [-3.2, -5.5, 0.55], [2.6, -9.0, 0.7], [-1.4, -13.5, 0.5],
    [3.4, -16.5, 0.45], [-4.0, -10.5, 0.4], [0.8, -18.5, 0.38],
    [1.6, -6.8, 0.32], [-2.6, -17.2, 0.3],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(sx, sy, sr, sr, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(226, 250, 248, 0.9)';
    ctx.fill();
    // 亮星带一点光晕
    if (sr > 0.45) {
      ctx.beginPath();
      ctx.ellipse(sx, sy, sr * 2.4, sr * 2.4, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(190, 240, 236, 0.16)';
      ctx.fill();
    }
  }

  /*
   * ② 两根柱子：**下粗上细**（收分）。
   * 这是中式和现代门框最根本的差别——直上直下的柱子一眼就是水泥框。
   */
  const botHalf = colW * 0.62;     // 柱脚半宽
  const topHalf = colW * 0.44;     // 柱头半宽
  for (const sgn of [-1, 1] as const) {
    /*
     * ⚠️ 柱子的**内缘必须正好贴着门内边**（`gW`），不能伸进门里。
     *
     * 第一版 `cx = gW + colW * 0.5`、柱半宽 `botHalf = colW * 0.62`，
     * 内缘落在 `gW - 0.26`——伸进门内了。柱础更糟（`botHalf * 1.5`），
     * 伸进去 0.64。那些描边（深褐）压在门内的暗底上，
     * 就是门里那两道**红棕色的竖线**，看着像"门里又立了两根柱子"。
     *
     * 现在 `cx = gW + botHalf`，柱内缘正好 = `gW`；柱础半宽也收到 `botHalf`。
     */
    const cx = sgn * (gW + botHalf);
    const lit = sgn < 0;
    /*
     * 柱身：**不带描边**（`'none'`）。
     * 柱子的内缘正好贴在门内的暗底边上，那条暖褐色的描边
     * 压在深蓝黑的底上会显成一条**红棕色的竖线**（实机就是门里两道红线）。
     * 所以填充照画，描边只在外侧补一条。
     */
    poly(ctx, [
      [cx - botHalf, gBot], [cx + botHalf, gBot],
      [cx + topHalf, gTop], [cx - topHalf, gTop],
    ], lit ? '#c4c0b2' : '#9a9588', 'none');
    // 只在外侧（远离门的那一边）补一条深线
    seg(ctx, cx + sgn * botHalf, gBot, cx + sgn * topHalf, gTop,
      'rgba(52, 48, 40, 0.7)', 0.6);
    // 受光的一条（左柱的左沿、右柱的左沿都有一点）
    poly(ctx, [
      [cx - botHalf, gBot], [cx - botHalf * 0.35, gBot],
      [cx - topHalf * 0.35, gTop], [cx - topHalf, gTop],
    ], lit ? '#d8d4c6' : '#aeaa9c');
    // 柱础（下大上小的一块石头，**不外扩**，免得又伸进门里）
    poly(ctx, [
      [cx - botHalf, gBot + 0.6], [cx + botHalf, gBot + 0.6],
      [cx + botHalf, gBot - 1.8], [cx - botHalf, gBot - 1.8],
    ], lit ? '#bab5a8' : '#8e8a7e', 'none');
    // 柱础只在外侧和下沿描边
    seg(ctx, cx + sgn * botHalf, gBot + 0.6, cx + sgn * botHalf, gBot - 1.8,
      'rgba(52, 48, 40, 0.6)', 0.5);
    seg(ctx, cx - botHalf, gBot - 1.8, cx + botHalf, gBot - 1.8,
      'rgba(52, 48, 40, 0.6)', 0.5);

    /*
     * ③ **雀替**：柱子内侧、横梁下面那块**斜托**。
     *
     * 这是中式建筑最有辨识度的小构件之一，也是这一版"变中式"最要紧的一笔——
     * 有了它，柱和梁才像"长在一起"，而不是"两根杆顶一块板"。
     */
    poly(ctx, [
      [cx + sgn * topHalf, gTop], [cx + sgn * (topHalf + 3.0), gTop],
      [cx + sgn * (topHalf + 0.2), gTop + 3.2],
    ], lit ? '#d2ccbc' : '#a8a294', EDGE, 0.4);
  }

  /*
   * ④ 门楣 + **斗拱**
   *
   * 门楣是一道横梁，两头**挑出去**（中式门楣都出头）。
   * 梁下再压一层"斗拱"：一道更细的横线 + 几个小方块，
   * 读成"一层一层的托"，不用画清楚。
   */
  const beamY = gTop;
  poly(ctx, [
    [-gW - colW - 1.4, beamY], [gW + colW + 1.4, beamY],
    [gW + colW + 1.4, beamY - 2.4], [-gW - colW - 1.4, beamY - 2.4],
  ], '#b6b2a4', EDGE, 0.55);
  poly(ctx, [
    [-gW - colW - 1.4, beamY], [gW + colW + 1.4, beamY],
    [gW + colW + 1.4, beamY - 0.9], [-gW - colW - 1.4, beamY - 0.9],
  ], '#cac6b8');

  // 斗拱：梁下一排小托块（五六个，等距）
  for (let i = -2; i <= 2; i++) {
    const bx = i * (gW * 0.62);
    poly(ctx, [
      [bx - 1.1, beamY + 0.1], [bx + 1.1, beamY + 0.1],
      [bx + 0.7, beamY + 1.7], [bx - 0.7, beamY + 1.7],
    ], '#a8a294', EDGE, 0.3);
    // 每个托块上再一道更细的（"重拱"的意思）
    seg(ctx, bx - 1.3, beamY + 0.2, bx + 1.3, beamY + 0.2, '#8e8a7c', 0.5);
  }

  /*
   * ⑤ **匾额**：门楣正中一块暗格（不写字——一格大小写不下）。
   * 有匾才有"这是有名字的门"，没有匾就是个通道。
   */
  poly(ctx, [
    [-3.4, beamY - 0.5], [3.4, beamY - 0.5],
    [3.4, beamY - 2.2], [-3.4, beamY - 2.2],
  ], '#6f7f80', EDGE, 0.45);
  seg(ctx, -2.4, beamY - 1.35, 2.4, beamY - 1.35, 'rgba(196, 240, 232, 0.85)', 0.55);

  /*
   * ⑥ **门楼顶**：正立面的中式屋顶（**不能用 `hipRoof`**）。
   *
   * ── 为什么不能用 `hipRoof` ─────────────────────────────────────
   * 用户 2026-12-13：「这个 hipRoof 屋顶是给 45 度视角的建筑用的，
   * 我们现在这个众妙之门是正对着看，所以不能直接复用，会出问题。」
   *
   * 这条是对的，而且是最容易漏的一类错：`hipRoof` 的屋脊是沿**世界坐标轴**
   * 走的，在 45° 等轴测下**两端一高一低**（差 `2·ridge·0.595`）——
   * 那是给棋盘上斜着摆的殿宇用的。
   * 而众妙之门是**正对着镜头**画的（门框是竖直的矩形、门内是梯形的洞），
   * 它的屋顶也必须是**正立面**：**水平的脊、梯形的前坡、檐口两端起翘**。
   * 套 `hipRoof` 出来是一个歪的斜顶，和正着的门框完全对不上——图上就是"帽子歪了"。
   *
   * 所以这里自己画正立面屋顶，四笔：
   *   ① 前坡（一个上窄下宽的梯形，上边就是脊线）
   *   ② 瓦垄（从脊到檐的几道斜线）
   *   ③ 正脊（一条水平粗线，两端各出一个吻）
   *   ④ 檐口（一条水平线 + 两端上翘的角，这是中式屋顶的第四要素）
   */
  const roofHalf = 11.6;                    // 屋顶半宽（比门总半宽 9.8 宽出屋檐）
  const ridgeHalf = roofHalf * 0.7;         // 脊的半长
  const eaveY = beamY - 3.0;                // 檐口高度
  const ridgeY = beamY - 8.6;               // 正脊高度
  const tipUp = 1.7;                        // 檐口两端起翘

  // ① 前坡：梯形（上边 = 脊，下边 = 檐）
  poly(ctx, [
    [-ridgeHalf, ridgeY], [ridgeHalf, ridgeY],
    [roofHalf, eaveY - tipUp * 0.5], [roofHalf * 0.97, eaveY],
    [-roofHalf * 0.97, eaveY], [-roofHalf, eaveY - tipUp * 0.5],
  ], '#8b97a0', EDGE, 0.6);
  // 坡面受光的左上（正立面也要有明暗，不然是一张纸）
  poly(ctx, [
    [-ridgeHalf, ridgeY], [0, ridgeY],
    [0, eaveY], [-roofHalf * 0.97, eaveY], [-roofHalf, eaveY - tipUp * 0.5],
  ], '#9aa6ae');

  // ② 瓦垄：从脊到檐，等距几道（正对着看，所以是竖斜线，不是斜菱形）
  for (let i = -3; i <= 3; i++) {
    const t = i / 3.4;
    seg(ctx, t * ridgeHalf, ridgeY + 0.4, t * roofHalf * 0.94, eaveY - 0.2,
      'rgba(58, 72, 82, 0.45)', 0.32);
  }

  // ③ 正脊：水平粗线 + 两端各一个吻（往上翘的小块）
  seg(ctx, -ridgeHalf - 0.4, ridgeY, ridgeHalf + 0.4, ridgeY, '#4e5a64', 1.7);
  for (const sgn of [-1, 1] as const) {
    poly(ctx, [
      [sgn * (ridgeHalf + 0.4), ridgeY], [sgn * (ridgeHalf + 0.4), ridgeY - 2.4],
      [sgn * (ridgeHalf - 0.6), ridgeY - 2.0], [sgn * (ridgeHalf - 0.2), ridgeY],
    ], '#4e5a64', EDGE, 0.35);
  }

  // ④ 檐口：一条水平线，两端**上翘**（中式屋顶缺这一笔就平了）
  seg(ctx, -roofHalf * 0.97, eaveY, roofHalf * 0.97, eaveY, '#4e5a64', 1.3);
  for (const sgn of [-1, 1] as const) {
    poly(ctx, [
      [sgn * roofHalf * 0.97, eaveY], [sgn * roofHalf, eaveY - tipUp * 0.5],
      [sgn * roofHalf * 0.9, eaveY + 0.4],
    ], '#5a6670', EDGE, 0.35);
  }
  // 檐口下面的一道暗（檐口的厚度，不然屋顶像贴上去的）
  poly(ctx, [
    [-roofHalf * 0.97, eaveY], [roofHalf * 0.97, eaveY],
    [roofHalf * 0.97, eaveY + 1.1], [-roofHalf * 0.97, eaveY + 1.1],
  ], 'rgba(48, 58, 66, 0.55)', 'none');

  /*
   * ⑥·五 **门槛**（下槛）。
   *
   * 这笔有两个作用，都很实在：
   *   ① 中式门本来就有一道门槛，没有它门是"一个洞"不是"一道门"；
   *   ② **盖住阵营环**。阵营环是个椭圆（半高 4.2），它的上半会穿过门内
   *      下部——在深色的门内底上显成一条红棕色的横线（实机看就是"门里有红线"）。
   *      门槛压在门内底部，正好把它挡住，只在门的左右两侧露出来。
   */
  const thY = gBot + 1.4;               // 门槛上沿
  poly(ctx, [
    [-gW - 0.2, thY + 2.6], [gW + 0.2, thY + 2.6],
    [gW + 0.2, thY - 1.6], [-gW - 0.2, thY - 1.6],
  ], '#a8a294', EDGE, 0.5);
  // 门槛的受光面（上沿一条亮边）
  poly(ctx, [
    [-gW - 0.2, thY + 2.6], [gW + 0.2, thY + 2.6],
    [gW + 0.2, thY + 1.5], [-gW - 0.2, thY + 1.5],
  ], '#c2bcae');

  /*
   * ⑦ 门里往外漏的一点光（门前的光斑，证明这光是活的）
   */
  ctx.beginPath();
  ctx.ellipse(0, -0.6, gW * 1.1, 1.9, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(176, 236, 232, 0.16)';
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

/* ═══════════════════════ 4. 魂灯 ═══════════════════════ */

/**
 * 魂灯：**一盏立在地上的灯**，火是青白色的。
 *
 * 它是个"死亡锚点"——主人倒下时把魂魄接住一次。所以这盏灯该看着
 * **有点冷、有点不该在人间**的味道，不能画成温馨的油灯。
 *
 * 三个关键：
 *  ① 火必须是**青白**（不是橙黄）。魂火和凡火必须分开——
 *     赤炎珠、炼器炉的火都是橙红，魂灯的火独一份青白。
 *  ② 灯外面罩一层**淡淡的魂光**（一圈青气）。
 *  ③ 灯柱细、灯座小，整盏灯要**瘦**——它不是建筑，是个法器。
 */
export function paintHunDeng(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  teamRing(ctx, opts);

  ctx.save();
  ctx.scale(opts.facing, 1);

  ctx.fillStyle = 'rgba(26, 22, 16, 0.26)';
  ctx.beginPath();
  ctx.ellipse(1.0, 0.5, 4.4, 1.8, 0.1, 0, Math.PI * 2);
  ctx.fill();

  /*
   * ① 灯座：一个小小的三角/梯形石座（不铺满格子——它是法器，不是坛）
   */
  poly(ctx, [
    [-3.2, 0], [0, 1.6], [3.2, 0], [1.6, -2.2], [-1.6, -2.2],
  ], '#8e8a7e', EDGE, 0.5);
  poly(ctx, [
    [-3.2, 0], [0, 1.6], [0, -0.5], [-1.6, -2.2],
  ], '#a4a094');
  // 座上一点刻纹（三档都不是，这里给两道，让它像个"器"）
  seg(ctx, -1.8, -1.0, 1.8, -1.0, 'rgba(80, 96, 96, 0.6)', 0.45);

  /*
   * ② 灯柱：细长，中间有一个**盘**（灯盏）
   */
  const poleTop = -13.5;
  poly(ctx, [
    [-0.85, -2.0], [0.85, -2.0],
    [0.6, poleTop], [-0.6, poleTop],
  ], '#7f7a6e', EDGE, 0.45);
  poly(ctx, [
    [-0.85, -2.0], [-0.25, -2.0],
    [-0.2, poleTop], [-0.6, poleTop],
  ], '#948f82');
  // 柱中一个环（装饰，也让它不像一根光杆）
  poly(ctx, [
    [-1.5, -8.0], [1.5, -8.6], [1.5, -9.4], [-1.5, -8.8],
  ], '#9c978a', EDGE, 0.35);

  /*
   * ③ 灯盏：一个**浅浅的托盘**（承接火苗）
   */
  poly(ctx, [
    [-3.0, poleTop + 0.4], [3.0, poleTop - 0.4],
    [2.2, poleTop - 1.8], [-2.2, poleTop - 1.0],
  ], '#8a8578', EDGE, 0.5);
  poly(ctx, [
    [-3.0, poleTop + 0.4], [3.0, poleTop - 0.4],
    [2.8, poleTop + 0.1], [-2.8, poleTop + 0.9],
  ], '#a8a396');

  /*
   * ④ **魂火**：青白色的火苗，往上偏。
   *
   * 火的形状用三笔叠：外焰（青）、内焰（更亮）、焰心（近白）。
   * 火苗要**窄而高**（魂火是"幽"的，不是"旺"的）。
   */
  const fy = poleTop - 2.0;
  /*
   * ⚠️ 火苗**不能太瘦长**。
   * 第一版高 9.4、半宽 2.6（比 3.6:1），实机是一个**青色的矛头/锥子**，
   * 完全不像火。火苗的高宽比大约是 2:1，而且**尖是钝的**——
   * 真正的火尖总在抖，不会收成一个数学的点。
   *
   * 所以：高度砍到 6.2，底部加宽到 3.2，并且尖端用一个**小横向偏移**
   * 做出"往一边飘"的样子（魂火尤其该飘，它是"幽"的）。
   */
  const flame = (h: number, w: number, col: string, sway: number): void => {
    poly(ctx, [
      [-w, fy + 1.6],
      [-w * 0.78, fy - h * 0.34],
      [-w * 0.3 + sway, fy - h * 0.8],
      [sway, fy - h],                                  // 尖（略钝，往 sway 那侧偏）
      [w * 0.34 + sway * 0.6, fy - h * 0.76],
      [w * 0.8, fy - h * 0.3],
      [w, fy + 1.6],
    ], col, 'none');
  };
  flame(6.2, 3.2, 'rgba(110, 196, 196, 0.42)', 0.5);
  flame(4.7, 2.2, 'rgba(160, 232, 228, 0.72)', 0.35);
  flame(2.9, 1.2, 'rgba(232, 254, 250, 0.95)', 0.2);
  // 火苗底下的一小条亮（"火在灯盏里烧"的接触点）
  ctx.beginPath();
  ctx.ellipse(0, fy + 1.4, 2.4, 0.8, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(206, 250, 246, 0.55)';
  ctx.fill();

  /*
   * ⑤ 灯外一圈**魂光**（横向的一圈淡青，包着火的腰部）
   */
  ctx.beginPath();
  ctx.ellipse(0, fy - 1.2, 7.2, 3.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(150, 226, 222, 0.16)';
  ctx.fill();

  /*
   * ⑥ 往上飘的两缕**魂丝**（极淡，说明这火连着"别处"）
   */
  for (const [dx, len] of [[-1.1, 5.5], [0.9, 7.5]] as const) {
    seg(ctx, dx * 0.6, fy - 4.4, dx, fy - 4.4 - len, 'rgba(180, 238, 232, 0.35)', 0.55);
  }

  ctx.restore();
  ctx.restore();
}

/* ═══════════════════════ 5. 灵体 ═══════════════════════ */

/**
 * 灵体：**一团飘在空中的青白光球**。
 *
 * 用户 2026-12-13：「还差了一个东西没画，就是"灵体"，高级修士死亡后会
 * 变成灵体逃脱然后重生，这个灵体还没画，我的想法就是画成一个光球就行了。」
 *
 * 这个判断很对，而且它本来就是最省画法的一件——看数值就知道：
 *
 *   `layer: 'air'` / `flight: true` / **maxHp 1** / atk 0 / armor 0 / move 3
 *
 * 它**不能打、挨一下就散、只会跑**，唯一的功能是逃回去重生。
 * 这种"没有形体、随时会消失"的东西，画形状反而是错的——
 * **形状越具体，越不像"魂"**。光球不需要五官、不需要手、不需要朝向。
 *
 * 三件容易混的东西，靠颜色和位置分开：
 *   · 赤炎珠 → 橙红、有火舌、离地近（是法器，在低空）
 *   · 魂灯   → 有灯柱、火苗细（是器物，立在地上）
 *   · **灵体 → 青白、最高、没有支点**（是魂，飘在空中）
 *
 * 画法：三层同心光（外晕 / 光体 / 内芯）+ 两三缕飘散的魂丝
 * + 一条指向地面环的牵引淡光（让它"悬着"而不是"贴在画面上"）。
 */
export function paintSpirit(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const pal = getAngledUnitTeamPalette(opts.owner, opts.dim);

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  /*
   * ① 阵营环：**空中单位要把环投在正下方的地面**，而且要虚线。
   *
   * 这两条都是照核心对飞行单位的做法（`angled-units.ts` 里
   * `ringY = airborne ? 10.2 : 0.6`，未选中时 `setLineDash([3.2, 2.2])`）。
   * 自定义画笔核心不会替我们画环，所以这里自己补，数值对齐它，
   * 免得灵体和别的空中单位看起来"不是一个系统"。
   */
  /*
   * ⚠️ 环的位置**跟着 `opts.airborne` 走，不要硬编码**。
   * 灵体虽然永远是 `layer: 'air'`，但万一以后规则改了（比如落地），
   * 硬编码 10.2 就会画出一个"浮在地面上方 10 单位的环"。
   * 数值和核心一致：空中 10.2 / 地面 0.6。
   */
  const ringY = opts.airborne ? 10.2 : 0.6;
  const rx = opts.selected || opts.target ? 11.4 : 9.8;
  const ry = opts.selected || opts.target ? 4.6 : 4.2;
  ctx.save();
  if (opts.airborne && !opts.selected && !opts.target) ctx.setLineDash([3.2, 2.2]);
  ctx.beginPath();
  ctx.ellipse(0, ringY, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = opts.selected
    ? 'rgba(210, 236, 248, 0.58)'
    : opts.target
      ? 'rgba(248, 224, 214, 0.58)'
      : pal.ringFill;
  ctx.fill();
  ctx.strokeStyle = opts.selected ? '#1f6c96' : opts.target ? '#c4322b' : pal.ring;
  ctx.lineWidth = opts.selected || opts.target ? 1.85 : 1.0;
  ctx.stroke();
  ctx.restore();

  /*
   * 光球的位置。
   *
   * ⚠️ 高度要和**核心给空中单位的定义**对齐：核心把飞行单位的阵营环
   * 投在屏幕下方 10.2（`ringY = airborne ? 10.2 : 0.6`），
   * 也就是"主体离地大约 10 个单位"。第一版球心给到 -21，
   * 结果球飘得离环太远，看着像"半空中很远的一团光"，不像"刚从这格升起来"。
   *
   * 现在 -13：离地 13 个单位，比人的头顶（-17.9）还高一点，但没飘走。
   * 半径也收到 4.6——第一版 5.4 比赤炎珠还大，会压过画面里其它召唤物。
   */
  const cy = opts.airborne ? -13.0 : -9.0;
  const cx = 0.6;
  const r = 4.6;

  /*
   * ② 从球心往下的一条**牵引淡光**，落到地面环上。
   * 这一笔的作用是"高度"：没有它，光球就浮在画面中间说不清在哪一层。
   */
  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 0.8);
  ctx.lineTo(cx * 0.4, ringY);
  ctx.lineTo(cx * 0.4 + 1.4, ringY);
  ctx.lineTo(cx + 1.6, cy + r * 0.8);
  ctx.closePath();
  /*
   * 浓度给到 0.26：第一版 0.14 几乎看不见，球和地面环读成"两个不相干的东西"。
   * 这条光的作用是**把球和环连起来**，让人知道"这团光属于下面那一格"。
   */
  ctx.fillStyle = 'rgba(196, 244, 240, 0.26)';
  ctx.fill();

  /*
   * ③ 三层同心光：外晕 → 光体 → 内芯。
   * 层层收小就是"辐射"，不需要任何形状——这是这套画法在
   * 小尺寸下最稳的地方（见 docs 第 8 条）。
   */
  for (const [sc, col] of [
    [2.5, 'rgba(150, 218, 214, 0.13)'],
    [1.7, 'rgba(178, 236, 230, 0.24)'],
    [1.15, 'rgba(212, 250, 244, 0.42)'],
  ] as const) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * sc, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  }
  // 光体
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(226, 252, 248, 0.86)';
  ctx.fill();
  // 内芯（偏左上，和全扩展光源一致）
  ctx.beginPath();
  ctx.arc(cx - r * 0.22, cy - r * 0.24, r * 0.52, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(250, 255, 254, 0.95)';
  ctx.fill();

  /*
   * ④ **魂丝**：三缕飘散的光，长度不一、方向不一。
   * 这是"它不稳定、随时会散"的唯一表达——
   * 一个完美的球是"珠子"，有飘散物的才是"魂"。
   */
  for (const [ang, len, w, a] of [
    [-0.55, 8.0, 0.95, 0.36],
    [-2.35, 6.0, 0.7, 0.26],
    [0.55, 5.0, 0.6, 0.2],
  ] as const) {
    const x0 = cx + Math.cos(ang) * r * 0.9;
    const y0 = cy + Math.sin(ang) * r * 0.9;
    seg(ctx, x0, y0,
      cx + Math.cos(ang) * (r + len), cy + Math.sin(ang) * (r + len) * 0.85,
      `rgba(214, 250, 244, ${a})`, w);
    // 丝的末梢一点（读成"散出去的一缕"）
    ctx.beginPath();
    ctx.arc(cx + Math.cos(ang) * (r + len), cy + Math.sin(ang) * (r + len) * 0.85,
      0.55, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(238, 254, 250, ${a + 0.2})`;
    ctx.fill();
  }

  /*
   * ⑤ 球心一点**极亮的核**（不是白色圆点，带一小圈更亮的光）。
   * 灵体是"魂"，核就是"魄"——这点亮度是它和普通光晕的区别。
   */
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.16, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  ctx.restore();
}
