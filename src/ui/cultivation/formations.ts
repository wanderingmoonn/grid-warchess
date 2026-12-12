/**
 * 修真扩展的**阵法**：杀伐 / 封印 / 守御 / 传送。
 *
 * ── 这批和前面所有美术的区别 ────────────────────────────────────
 * 阵法是**地上画的图**，不是建筑、不是器物。
 *
 * 有三条一次都不能犯：
 *   ① **不要立面**。一旦画出任何一面"墙"，它就变成薄盒子了。
 *   ② **不要厚度**。阵纹是贴在格子表面的一层，没有任何高度。
 *   ③ **不要投影**。地面上的东西不往旁边躺影子（`drawGroundShadow` 一律不调）。
 *
 * 唯一允许的"立体"是**就地浮起来的一点灵光**——那是灵气，不是物体。
 *
 * ── 四座共用一套底盘 ────────────────────────────────────────────
 * 结构完全一样，只有颜色和中心主纹不同：
 *
 *   ① 外圈双线（菱形，贴合格子的两个同心菱形）
 *   ② 四角符位（四个小符号，压在菱形的四个尖上）
 *   ③ 中心主纹（各自的识别点）
 *   ④ 一层淡淡的底色晕（让图案"亮"起来，而不是浮在草地上）
 *
 * | 阵   | 颜色 | 中心主纹     | 读法 |
 * |------|------|--------------|------|
 * | 杀伐 | 赤金 | 裂口式十字   | 残   |
 * | 封印 | 灰紫 | 锁扣 / 链环  | 封   |
 * | 守御 | 青白 | 盾形         | 护   |
 * | 传送 | 青碧 | 回环漩涡     | 通   |
 *
 * ── 为什么外圈要留断口 ──────────────────────────────────────────
 * 阵法是有 `maxHp` 的（30~60），会被打掉。外圈画成完美闭环的话，
 * 它就永远像"满血的阵"。所以四座的外圈都留 3~4 处断口，
 * 断口处再点一点碎光——读起来是"阵法在运转，但已经有些地方磨损了"。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { poly, seg } from './parts.ts';
/*
 * 只借格子的两个尺寸常量。
 * 阵法是"画在地上的一层图案"，**不用材质系统**（没有石材、瓦片、木头那些），
 * 全部颜色来自自己的 `PALETTES`——这也保证了它天然和建筑区分开。
 */
import { CELL_HALF_W, CELL_HALF_D } from './buildings.ts';

/**
 * 阵法配色。每座一组四个值：
 *   line   —— 主线条（阵纹）
 *   glow   —— 辉光（比 line 亮，画在外侧一圈）
 *   core   —— 中心主纹
 *   spark  —— 浮起来的碎光点
 */
interface FormationPalette {
  line: string;
  glow: string;
  core: string;
  spark: string;
}

const PALETTES: Record<'kill' | 'seal' | 'guard' | 'teleport', FormationPalette> = {
  kill: {
    line: 'rgba(196, 92, 58, 0.86)',
    glow: 'rgba(238, 152, 96, 0.34)',
    core: 'rgba(242, 176, 120, 0.95)',
    spark: 'rgba(255, 208, 150, 0.8)',
  },
  seal: {
    line: 'rgba(132, 116, 168, 0.86)',
    glow: 'rgba(176, 158, 214, 0.32)',
    core: 'rgba(206, 190, 236, 0.95)',
    spark: 'rgba(224, 212, 246, 0.8)',
  },
  /*
   * ⚠️ 守御阵第一版用的是极浅的青白（222,244,240），
   * 画在浅绿草地上**几乎看不见**——远看只有一个空框，盾完全消失。
   * 现在把主体压到中调青（110,170,176），只有中心那点亮留给高光。
   * 记一条：**淡色阵纹必须比地块更深**，不能比地块更亮。
   */
  guard: {
    line: 'rgba(96, 152, 158, 0.9)',
    glow: 'rgba(168, 214, 212, 0.3)',
    core: 'rgba(126, 186, 190, 0.95)',
    spark: 'rgba(212, 244, 240, 0.85)',
  },
  teleport: {
    line: 'rgba(96, 168, 168, 0.88)',
    glow: 'rgba(140, 212, 206, 0.34)',
    core: 'rgba(182, 240, 232, 0.95)',
    spark: 'rgba(212, 250, 244, 0.8)',
  },
};

/**
 * 阵法的底盘：外圈双线 + 四角符位 + 底色晕。
 *
 * ⚠️ 第一版把外圈切了很多断口（每边都切），远看没问题，放大一看是
 * **虚线胶带**——太规整的缺口反而比完整的圈更假。
 * 现在：外圈画成**连续的实线**，只在三处留很短的缺口（磨损），
 * 而且缺口位置不规律。
 */
function formationBase(
  ctx: CanvasRenderingContext2D,
  pal: FormationPalette,
  w: number, h: number,
  gaps: number[],
): void {
  /*
   * ① 底色晕：一层淡填充。
   * 没有它，阵纹直接压在草地上就像"草丛里画了几道线"，
   * 分不出这是"一块被法阵覆盖的地"。
   */
  poly(ctx, [[-w, 0], [0, h], [w, 0], [0, -h]], pal.glow, 'none');

  /**
   * 画一个菱形圈（`scale` 相对 w/h），按 `cuts` 切短缺口。
   *
   * `cuts` 是"沿周长 0~4 的位置"（4 条边 × 每边 0~1）。
   * 每条边最多切**一个**很短的缺口（0.045），这样断口看着是"磨损"，
   * 不是"虚线"。
   */
  const ring = (scale: number, color: string, width: number, cuts: number[]): void => {
    const rw = w * scale, rh = h * scale;
    const edges: Array<[[number, number], [number, number]]> = [
      [[-rw, 0], [0, rh]],
      [[0, rh], [rw, 0]],
      [[rw, 0], [0, -rh]],
      [[0, -rh], [-rw, 0]],
    ];
    edges.forEach(([a, b], i) => {
      const onEdge = cuts.filter((c) => Math.floor(c) === i).map((c) => c - i);
      if (!onEdge.length) {
        seg(ctx, a[0], a[1], b[0], b[1], color, width);
        return;
      }
      const cutW = 0.045;
      const spans: Array<[number, number]> = [];
      let from = 0;
      for (const c of onEdge.sort((x, y) => x - y)) {
        if (c - cutW > from) spans.push([from, c - cutW]);
        from = c + cutW;
      }
      if (from < 1) spans.push([from, 1]);
      for (const [t0, t1] of spans) {
        seg(ctx, a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0,
          a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1, color, width);
      }
    });
  };
  // 外圈：粗一点，三道短缺口（位置不规律）
  ring(0.94, pal.line, 1.6, gaps);
  // 内圈：细，完整（有内圈完整、外圈有缺口，才像"磨损"而不是"没画完"）
  ring(0.78, pal.line, 0.55, []);

  /*
   * ② 四角符位：**小菱形描边 + 中心一点**，不是实心黑点。
   * 第一版画的实心小菱形，放大看像钉子钉在四个角上。
   */
  for (const [sx, sy] of [[-w * 0.94, 0], [w * 0.94, 0], [0, h * 0.94], [0, -h * 0.94]] as const) {
    const s = 1.9;
    poly(ctx, [[sx, sy - s], [sx + s, sy], [sx, sy + s], [sx - s, sy]], 'none', pal.line, 0.8);
    ctx.beginPath();
    ctx.ellipse(sx, sy, 0.7, 0.7, 0, 0, Math.PI * 2);
    ctx.fillStyle = pal.core;
    ctx.fill();
  }
}

/* ═══════════════════════ 1. 杀伐阵 ═══════════════════════ */

/**
 * 杀伐阵：**裂口式十字**。
 *
 * 中心是一个被"撕开"的十字——四条臂都不完整，中间有一道缺口，
 * 十字的断口处往外溅出几线火星。这是"杀伐"唯一能一格画清的形态。
 */
export function paintKillFormation(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const pal = PALETTES.kill;
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  const w = CELL_HALF_W - 1.0, h = CELL_HALF_D - 0.8;
  formationBase(ctx, pal, w, h, [0.58, 2.12, 3.34]);

  // 中心十字：四条臂，每条都从离中心一段距离处开始（中间留缺口）
  const inner = 2.6, outer = w * 0.52;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    seg(ctx, dx * inner, dy * inner * (h / w), dx * outer, dy * outer * (h / w), pal.core, 1.5);
    // 臂端的尖（一个小三角，读成"刺"）
    const ex = dx * outer, ey = dy * outer * (h / w);
    poly(ctx, [
      [ex, ey - 1.4], [ex + dx * 2.0, ey + dy * 1.0], [ex, ey + 1.4],
    ], pal.core, 'none');
  }
  // 中心缺口的一圈（一个不闭合的小菱形，读成"中心被撕开"）
  poly(ctx, [[-2.4, 0], [0, 1.6], [2.4, 0], [0, -1.6]], 'none', pal.core, 0.7);

  // 溅出的火星（四道短射线）
  for (const a of [-0.7, 0.5, 2.3, 3.9]) {
    const r0 = 6.0, r1 = 9.2;
    seg(ctx, Math.cos(a) * r0, Math.sin(a) * r0 * (h / w) * 1.4,
      Math.cos(a) * r1, Math.sin(a) * r1 * (h / w) * 1.4, pal.spark, 0.6);
  }

  ctx.restore();
}

/* ═══════════════════════ 2. 封印阵 ═══════════════════════ */

/**
 * 封印阵：**锁扣 + 链环**。
 *
 * 中心一个方框（锁体）+ 一条横穿它的链子（两个环扣）。
 * "封"这个字，一格画得清的就是"一把锁"。
 */
export function paintSealFormation(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const pal = PALETTES.seal;
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  const w = CELL_HALF_W - 1.0, h = CELL_HALF_D - 0.8;
  formationBase(ctx, pal, w, h, [1.42, 2.66, 3.88]);

  /*
   * 锁体：一个菱形框（不是正方形——正方形在这个角度会歪，菱形才对得上格子）。
   * 注意这是"图案"，所以只有线，没有厚度。
   */
  const lw = 5.0, lh = 3.4;
  poly(ctx, [[-lw, 0], [0, lh], [lw, 0], [0, -lh]], 'none', pal.core, 1.2);
  poly(ctx, [[-lw * 0.6, 0], [0, lh * 0.6], [lw * 0.6, 0], [0, -lh * 0.6]], 'none', pal.line, 0.6);

  // 链子：左、右各两环，横穿锁体
  for (const sgn of [-1, 1] as const) {
    for (let i = 0; i < 2; i++) {
      const cx = sgn * (lw + 2.2 + i * 3.4);
      const rr = 2.0 - i * 0.2;
      poly(ctx, [[cx - rr, 0], [cx, rr * (h / w) * 1.7], [cx + rr, 0], [cx, -rr * (h / w) * 1.7]],
        'none', pal.core, 0.9);
    }
  }
  // 锁孔：中心一点
  ctx.beginPath();
  ctx.arc(0, 0, 0.9, 0, Math.PI * 2);
  ctx.fillStyle = pal.core;
  ctx.fill();

  // 四道向内的牵引线（"封住"的力从四面聚过来）
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    seg(ctx, dx * 9.4, dy * 9.4 * (h / w), dx * 6.4, dy * 6.4 * (h / w), pal.spark, 0.5);
  }

  ctx.restore();
}

/* ═══════════════════════ 3. 守御阵 ═══════════════════════ */

/**
 * 守御阵：**盾形**。
 *
 * 中心一面盾（上宽下尖），外面套一道弧。
 * 盾是"护"这个字最不用解释的形态，一格也认得出来。
 */
export function paintGuardFormation(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const pal = PALETTES.guard;
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  const w = CELL_HALF_W - 1.0, h = CELL_HALF_D - 0.8;
  formationBase(ctx, pal, w, h, [0.34, 1.86, 3.12]);

  /*
   * 盾：上边一条横线，两侧往下收，底部一个尖。
   * 在等轴测里"上边"要压扁一点（`* 0.55`），否则盾会显得太高。
   */
  const sw = 5.6, st = -3.6, sb = 3.4;
  poly(ctx, [
    [-sw, st], [sw, st], [sw, st * 0.2],
    [0, sb], [-sw, st * 0.2],
  ], 'none', pal.core, 1.3);
  // 盾面的中轴（一条竖线，让盾有"正面")
  seg(ctx, 0, st * 0.85, 0, sb * 0.72, pal.line, 0.8);
  // 盾心的一个圆（护心镜）
  ctx.beginPath();
  ctx.ellipse(0, st * 0.1, 1.9, 1.3, 0, 0, Math.PI * 2);
  ctx.strokeStyle = pal.core;
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // 外弧：左右各一道，像"护罩"
  for (const sgn of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse(sgn * 2.0, 0, 8.4, 5.0, 0, sgn > 0 ? -1.15 : Math.PI - 0.4, sgn > 0 ? 1.15 : Math.PI + 0.4);
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }

  ctx.restore();
}

/* ═══════════════════════ 4. 传送阵 ═══════════════════════ */

/**
 * 传送阵：**回环漩涡**。
 *
 * 中心是两条互相咬合的螺旋线（不是同心圆——同心圆是"波纹"，
 * 螺旋才是"往里吸"）。外面一圈跑着几个光点，是"传送中"的意思。
 */
export function paintTeleportFormation(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const pal = PALETTES.teleport;
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  const w = CELL_HALF_W - 1.0, h = CELL_HALF_D - 0.8;
  formationBase(ctx, pal, w, h, [0.72, 2.28, 3.56]);

  /*
   * 螺旋：两条相反的，各转 2.2 圈。
   * 用折线近似（`seg` 连一串点），不用贝塞尔——一格大小看的是"走向"，
   * 不是曲线精度，折线足够而且更好控。
   */
  const drawSpiral = (sgn: number): void => {
    const steps = 34;
    let px = 0, py = 0;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const ang = sgn * t * Math.PI * 2.4;
      const rad = t * 6.4;
      const nx = Math.cos(ang) * rad;
      const ny = Math.sin(ang) * rad * (h / w) * 1.5;
      if (i > 1) seg(ctx, px, py, nx, ny, pal.core, 1.0 - t * 0.5);
      px = nx; py = ny;
    }
  };
  drawSpiral(1);
  drawSpiral(-1);

  // 中心的"眼"（传送的出口）
  ctx.beginPath();
  ctx.ellipse(0, 0, 2.2, 1.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = pal.glow;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 0, 1.1, 0.75, 0, 0, Math.PI * 2);
  ctx.fillStyle = pal.core;
  ctx.fill();

  // 外圈跑着的三个光点（传送中）
  for (const ang of [-0.5, 2.1, 4.4]) {
    const rx = Math.cos(ang) * w * 0.72;
    const ry = Math.sin(ang) * h * 0.72;
    ctx.beginPath();
    ctx.ellipse(rx, ry, 1.3, 0.9, 0, 0, Math.PI * 2);
    ctx.fillStyle = pal.spark;
    ctx.fill();
  }

  ctx.restore();
}
