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
 * 众妙之门：**一道立在地上的门**，门里是深不见底的光。
 *
 * 它是 `building`，但**不能按房子画**——没有墙、没有屋顶、没有台基。
 * 就是一道**孤零零的门框**立在那儿。门的"过分"感全靠门里有东西。
 *
 * 门的形制用中式：两根方形石柱 + 一道门楣 + 一点檐下的浅浮雕。
 * 门内不是"通道"，是**一片旋转的星辉**（"众妙"两个字全在这里）。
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
  ctx.ellipse(1.0, 0.5, 7.0, 2.6, 0.1, 0, Math.PI * 2);
  ctx.fill();

  /*
   * ① **门里**的东西先画（它在门框后面）。
   *
   * 一片竖直的光：外面淡、中间亮，中间还有几点星。
   * 这是"众妙"——深、亮、看不透。
   */
  const gx = 0;                 // 门中心
  const gTop = -22.0;           // 门内光的顶
  const gBot = -1.2;            // 门内光的底
  const gW = 5.2;               // 门内半宽

  // 光柱（三层，从外到内变亮）
  for (const [sc, col] of [
    [1.22, 'rgba(120, 186, 200, 0.16)'],
    [1.0, 'rgba(156, 220, 226, 0.3)'],
    [0.66, 'rgba(212, 248, 246, 0.5)'],
  ] as const) {
    poly(ctx, [
      [gx - gW * sc, gBot], [gx + gW * sc, gBot],
      [gx + gW * sc * 0.86, gTop], [gx - gW * sc * 0.86, gTop],
    ], col, 'none');
  }
  // 门里的星点（四五点，位置不对称）
  for (const [sx, sy, sr] of [
    [-1.8, -6.5, 0.5], [1.4, -10.5, 0.65], [-0.6, -14.8, 0.45],
    [2.0, -17.5, 0.4], [-2.2, -12.0, 0.35],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(sx * 1.1, sy, sr, sr, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(240, 255, 252, 0.85)';
    ctx.fill();
  }

  /*
   * ② 门框：两根**方形石柱** + 一道门楣。
   *
   * 柱子用石色（和宗门一样的白石），但要**画得细**——
   * 粗了就成了"两堵墙"，门就成房子了。
   */
  const colW = 2.0;             // 柱宽
  // 左柱（受光）
  poly(ctx, [
    [-gW - colW, gBot], [-gW, gBot],
    [-gW, gTop - 1.2], [-gW - colW, gTop - 1.2],
  ], '#c4c0b2', EDGE, 0.55);
  poly(ctx, [
    [-gW - colW, gBot], [-gW - colW * 0.45, gBot],
    [-gW - colW * 0.45, gTop - 1.2], [-gW - colW, gTop - 1.2],
  ], '#d6d2c4');
  // 右柱（背光）
  poly(ctx, [
    [gW, gBot], [gW + colW, gBot],
    [gW + colW, gTop - 1.2], [gW, gTop - 1.2],
  ], '#9a9588', EDGE, 0.55);

  /*
   * ③ 门楣：横跨两根柱子顶上的一道横梁，**两头各挑出去一点**
   * （中式门楣都出头，这一笔让它不像"两根柱子顶一块板"）。
   */
  poly(ctx, [
    [-gW - colW - 1.6, gTop - 1.2], [gW + colW + 1.6, gTop - 1.2],
    [gW + colW + 1.6, gTop - 3.4], [-gW - colW - 1.6, gTop - 3.4],
  ], '#b6b2a4', EDGE, 0.55);
  poly(ctx, [
    [-gW - colW - 1.6, gTop - 1.2], [gW + colW + 1.6, gTop - 1.2],
    [gW + colW + 1.6, gTop - 1.9], [-gW - colW - 1.6, gTop - 1.9],
  ], '#cac6b8');
  // 门楣中间一块**匾**（一个暗格 + 一道横线，不写字——一格大小写不下）
  poly(ctx, [
    [-3.2, gTop - 1.7], [3.2, gTop - 1.7],
    [3.2, gTop - 3.1], [-3.2, gTop - 3.1],
  ], '#6f7f80', EDGE, 0.4);
  seg(ctx, -2.2, gTop - 2.4, 2.2, gTop - 2.4, 'rgba(196, 240, 232, 0.8)', 0.5);

  /*
   * ④ 柱子底下两个**石础**（不然柱子像是插在地上）
   */
  for (const sgn of [-1, 1] as const) {
    const cx = sgn > 0 ? gW + colW * 0.5 : -gW - colW * 0.5;
    poly(ctx, [
      [cx - colW * 0.85, 0.4], [cx + colW * 0.85, 0.4],
      [cx + colW * 0.7, -1.4], [cx - colW * 0.7, -1.4],
    ], sgn > 0 ? '#a8a396' : '#bab5a8', EDGE, 0.45);
  }

  /*
   * ⑤ 门里往外漏的一点光（门前的"光斑"，证明这光是活的）
   */
  ctx.beginPath();
  ctx.ellipse(0, -0.8, gW * 1.5, 2.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(180, 240, 238, 0.22)';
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
