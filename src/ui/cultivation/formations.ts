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
 *   ① 地面阵环（**不是贴合格子的菱形**，见下）
 *   ② 四个符位（小菱形，位置在环上）
 *   ③ 中心主纹（各自的识别点）
 *   ④ 一层淡淡的底色晕（让图案"亮"起来，而不是浮在草地上）
 *   ⑤ **飘在阵上空的符文**（2026-12-13 加）
 *
 * | 阵   | 颜色 | 中心主纹     | 读法 |
 * |------|------|--------------|------|
 * | 杀伐 | 赤金 | 裂口式十字   | 残   |
 * | 封印 | 灰紫 | 锁扣 / 链环  | 封   |
 * | 守御 | 青白 | 盾形         | 护   |
 * | 传送 | 青碧 | 回环漩涡     | 通   |
 *
 * ── 为什么阵环不再是"贴合格子的菱形" ────────────────────────────
 * 用户 2026-12-13：「阵法不一定需要方形以及贴合格子，现在看着方方的有些怪。」
 *
 * 第一版把阵环画成正好贴合格子的菱形，结果它看起来就是**地上刷了一个菱形框**——
 * 太像"格子的装饰"，不像"布下的法阵"。
 *
 * 现在阵环**内缩一圈、并且略扁**（不是格子的等比例缩放），
 * 再加一圈旋转 45° 的细环，两层错开——立刻不像"格子的边框"。
 * 中心主纹也不再按格子的比例压扁，用接近正圆的形状，它才像"法阵的核心"。
 *
 * ── 为什么外圈要留断口 ──────────────────────────────────────────
 * 阵法是有 `maxHp` 的（30~60），会被打掉。外圈画成完美闭环的话，
 * 它就永远像"满血的阵"。所以四座的外圈都留 3~4 处断口，
 * 断口处再点一点碎光——读起来是"阵法在运转，但已经有些地方磨损了"。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { cultAnim, type CultAnim } from '../combat-cultivation.ts';
import { poly, seg } from './parts.ts';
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
 * 阵法的地面部分：两层环 + 符位 + 底色晕。
 *
 * ⚠️ 关键改动（用户 2026-12-13：「看着方方的有些怪」）：
 * 第一版把阵环画成**正好贴合格子的菱形**，结果像"地上刷了个菱形框"，
 * 读起来是格子的装饰，不是布下的法阵。
 *
 * 现在：
 *   · 内环**内缩到 0.72**，而且**再压扁一点**（`h * 0.86`）——
 *     不再和格子同比例，视觉上就"离开"了格子的边
 *   · 外环**旋转 45°**（画成正着的方框），比内环大一圈
 *   两个方向不同的环叠起来，立刻读成"法阵"，而不是"菱形边框"
 *
 * 只有内环留磨损缺口；外环完整。缺一条比缺两条更像"还在运转"。
 */
function formationGround(
  ctx: CanvasRenderingContext2D,
  pal: FormationPalette,
  w: number, h: number,
  cuts: number[],
): void {
  /*
   * ① 底色晕：一层淡填充。
   * 没有它，阵纹直接压在草地上就像"草丛里画了几道线"。
   */
  poly(ctx, [[-w * 0.92, 0], [0, h * 0.9], [w * 0.92, 0], [0, -h * 0.9]], pal.glow, 'none');

  /**
   * 内环：菱形，但有磨损缺口。
   * `cuts` 是"沿周长 0~4 的位置"（4 条边 × 每边 0~1）。
   */
  const ring = (scaleX: number, scaleY: number, color: string, width: number, useCuts: boolean): void => {
    const rw = w * scaleX, rh = h * scaleY;
    const edges: Array<[[number, number], [number, number]]> = [
      [[-rw, 0], [0, rh]],
      [[0, rh], [rw, 0]],
      [[rw, 0], [0, -rh]],
      [[0, -rh], [-rw, 0]],
    ];
    edges.forEach(([a, b], i) => {
      const onEdge = useCuts ? cuts.filter((c) => Math.floor(c) === i).map((c) => c - i) : [];
      if (!onEdge.length) {
        seg(ctx, a[0], a[1], b[0], b[1], color, width);
        return;
      }
      const cutW = 0.04;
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

  /*
   * ⚠️ **不要外方框**。
   * 试过加一个"旋转 45° 的正方框"来打破菱形感，结果更糟——
   * 那圈方框直接把整个阵框成了"一个方框里的菱形"，比原来更方。
   * 打破方形靠的是**飘在空中的符文**（它们的轨道是圆的），
   * 以及中心主纹本身是圆的，不是靠再加一层框。
   */

  ring(0.7, 0.62, pal.line, 1.5, true);
  ring(0.46, 0.4, pal.line, 0.5, false);

  /*
   * ② 四个符位：**小菱形描边 + 中心一点**（不是实心黑点，那个像钉子）。
   * 位置在**内环的四个尖**上，而不是格子的四个角——
   * 这也是"离开格子"的一步。
   */
  for (const [sx, sy] of [
    [-w * 0.7, 0], [w * 0.7, 0], [0, h * 0.62], [0, -h * 0.62],
  ] as const) {
    const sx2 = 1.8, sy2 = 1.2;
    poly(ctx, [[sx, sy - sy2], [sx + sx2, sy], [sx, sy + sy2], [sx - sx2, sy]], 'none', pal.line, 0.75);
    ctx.beginPath();
    ctx.ellipse(sx, sy, 0.65, 0.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = pal.core;
    ctx.fill();
  }
}

/**
 * 阵上空的**飘浮符文**。
 *
 * 用户 2026-12-13：「阵法上空不需要完全空着，可以飘一些符文。」
 *
 * 这一笔比看上去重要得多——**阵法从"地上的图"变成"立起来的法阵"**，
 * 靠的就是空中有东西在转。完全没有高度也不行，那是张地毯。
 *
 * 画法：三到五个小符号，**围着中心排成一个椭圆轨道**，
 * 越靠上的越大越亮（近大远小反过来用：上面的离眼"近"，因为它在空中）。
 * 每个符不画具体字（一格大小写不下），只用两三笔折线表示"符"。
 *
 * @param items 每个元素是 [轨道角, 高度(负=高), 大小, 亮度]
 */
function floatingRunes(
  ctx: CanvasRenderingContext2D,
  pal: FormationPalette,
  w: number, h: number,
  items: Array<[number, number, number, number]>,
  ca?: CultAnim,
): void {
  const orbit = ca?.active ? ca.t * 0.55 : 0;
  items.forEach(([ang0, lift0, size, alpha], i) => {
    const ang = ang0 + orbit;
    const lift = lift0 + (ca?.active ? Math.sin(ca.t * 2.1 + i * 1.4) * 1.15 : 0);
    const x = Math.cos(ang) * w * 0.56;
    const y = Math.sin(ang) * h * 0.44 + lift;
    const col = pal.core;
    const hi = `rgba(255, 255, 255, ${Math.min(1, alpha + 0.25)})`;
    const lw = Math.max(1.0, size * 0.42);
    seg(ctx, x, y - size, x, y + size, col, lw + 0.7);
    seg(ctx, x - size * 1.0, y - size * 0.45, x + size * 1.0, y - size * 0.45, col, lw + 0.5);
    seg(ctx, x - size * 0.7, y + size * 0.55, x + size * 0.7, y + size * 0.55, col, lw + 0.5);
    seg(ctx, x, y - size, x, y + size, hi, lw * 0.6);
    seg(ctx, x - size * 1.0, y - size * 0.45, x + size * 1.0, y - size * 0.45, hi, lw * 0.45);
    seg(ctx, x - size * 0.7, y + size * 0.55, x + size * 0.7, y + size * 0.55, hi, lw * 0.45);
    ctx.beginPath();
    ctx.ellipse(x, y, size * 1.5, size * 0.9, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.1})`;
    ctx.fill();
  });
}

/* ═══════════════════════ 1. 杀伐阵 ═══════════════════════ */

export function paintKillFormation(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const pal = PALETTES.kill;
  const ca = cultAnim(opts);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  const w = CELL_HALF_W - 1.0, h = CELL_HALF_D - 0.8;
  formationGround(ctx, pal, w, h, [0.58, 2.12, 3.34]);
  floatingRunes(ctx, pal, w, h, [
    [-0.75, -13.5, 2.0, 0.8],
    [0.55, -16.0, 2.4, 0.9],
    [2.3, -11.5, 1.7, 0.62],
    [3.6, -15.0, 2.1, 0.72],
  ], ca);

  const pulse = ca.active ? 1 + 0.08 * ca.breath : 1;
  const inner = 2.6 * pulse, outer = w * 0.52 * pulse;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    seg(ctx, dx * inner, dy * inner * (h / w), dx * outer, dy * outer * (h / w), pal.core, 1.5);
    const ex = dx * outer, ey = dy * outer * (h / w);
    poly(ctx, [
      [ex, ey - 1.4], [ex + dx * 2.0, ey + dy * 1.0], [ex, ey + 1.4],
    ], pal.core, 'none');
  }
  poly(ctx, [[-2.4 * pulse, 0], [0, 1.6 * pulse], [2.4 * pulse, 0], [0, -1.6 * pulse]], 'none', pal.core, 0.7);

  // 溅出的火星随运转脉动闪烁
  const sp = ca.active ? ca.cycle : 0;
  for (const [i, a] of ([-0.7, 0.5, 2.3, 3.9] as const).entries()) {
    const p = ca.active ? (sp + i * 0.25) % 1 : 0;
    const r0 = 6.0 + p * 2.2, r1 = 9.2 + p * 2.4;
    seg(ctx, Math.cos(a) * r0, Math.sin(a) * r0 * (h / w) * 1.4,
      Math.cos(a) * r1, Math.sin(a) * r1 * (h / w) * 1.4, pal.spark, 0.6);
  }

  ctx.restore();
}

/* ═══════════════════════ 2. 封印阵 ═══════════════════════ */

export function paintSealFormation(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const pal = PALETTES.seal;
  const ca = cultAnim(opts);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  const w = CELL_HALF_W - 1.0, h = CELL_HALF_D - 0.8;
  formationGround(ctx, pal, w, h, [1.42, 2.66, 3.88]);
  floatingRunes(ctx, pal, w, h, [
    [-0.9, -14.0, 2.1, 0.78],
    [0.35, -17.5, 2.5, 0.9],
    [1.9, -12.5, 1.8, 0.66],
    [3.3, -15.8, 2.0, 0.7],
    [4.6, -13.0, 1.6, 0.58],
  ], ca);

  const lockPulse = ca.active ? 1 + 0.06 * ca.breath : 1;
  const lw = 5.0 * lockPulse, lh = 3.4 * lockPulse;
  poly(ctx, [[-lw, 0], [0, lh], [lw, 0], [0, -lh]], 'none', pal.core, 1.2);
  poly(ctx, [[-lw * 0.6, 0], [0, lh * 0.6], [lw * 0.6, 0], [0, -lh * 0.6]], 'none', pal.line, 0.6);

  for (const sgn of [-1, 1] as const) {
    for (let i = 0; i < 2; i++) {
      const cx = sgn * (5.0 + 2.2 + i * 3.4);
      const rr = 2.0 - i * 0.2;
      poly(ctx, [[cx - rr, 0], [cx, rr * (h / w) * 1.7], [cx + rr, 0], [cx, -rr * (h / w) * 1.7]],
        'none', pal.core, 0.9);
    }
  }
  ctx.beginPath();
  ctx.arc(0, 0, 0.9 + (ca.active ? 0.22 * (0.5 + 0.5 * ca.breath) : 0), 0, Math.PI * 2);
  ctx.fillStyle = pal.core;
  ctx.fill();

  // 四道向内收缩的封印牵引波
  const pull = ca.active ? ca.cycle * 2.2 : 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    seg(ctx, dx * (9.4 - pull), dy * (9.4 - pull) * (h / w), dx * (6.4 - pull * 0.65), dy * (6.4 - pull * 0.65) * (h / w), pal.spark, 0.5);
  }

  ctx.restore();
}

/* ═══════════════════════ 3. 守御阵 ═══════════════════════ */

export function paintGuardFormation(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const pal = PALETTES.guard;
  const ca = cultAnim(opts);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  const w = CELL_HALF_W - 1.0, h = CELL_HALF_D - 0.8;
  formationGround(ctx, pal, w, h, [0.34, 1.86, 3.12]);
  floatingRunes(ctx, pal, w, h, [
    [-0.6, -13.0, 1.9, 0.74],
    [0.8, -16.5, 2.3, 0.86],
    [2.2, -12.0, 1.7, 0.6],
    [3.9, -14.8, 1.9, 0.68],
  ], ca);

  const mrx = 6.4, mry = 4.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, mrx, mry, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(150, 196, 198, ${(0.22 + (ca.active ? 0.08 * (0.5 + 0.5 * ca.breath) : 0)).toFixed(3)})`;
  ctx.fill();
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, 0, mrx * 0.82, mry * 0.82, 0, 0, Math.PI * 2);
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 0.55;
  ctx.stroke();

  const spin = ca.active ? ca.t * 0.45 : 0;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8 + spin;
    const r0 = 0.84, r1 = i % 2 === 0 ? 0.97 : 0.9;
    seg(ctx, Math.cos(a) * mrx * r0, Math.sin(a) * mry * r0,
      Math.cos(a) * mrx * r1, Math.sin(a) * mry * r1, pal.core, 0.75);
  }

  ctx.beginPath();
  ctx.ellipse(0, 0, 1.8, 1.25, 0, 0, Math.PI * 2);
  ctx.fillStyle = pal.core;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.8, 0.56, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fill();

  // 罡气双弧持续环绕八卦镜旋转
  const auraSpin = ca.active ? -ca.t * 0.72 : 0;
  for (const sgn of [-1, 1] as const) {
    const a0 = (sgn > 0 ? -1.05 : Math.PI - 0.55) + auraSpin;
    const a1 = (sgn > 0 ? 1.05 : Math.PI + 0.55) + auraSpin;
    ctx.beginPath();
    ctx.ellipse(0, 0, mrx * 1.42, mry * 1.42, 0, a0, a1);
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 0.6;
    ctx.stroke();
    for (const e of [-1.05, 1.05]) {
      const a = (sgn > 0 ? e : Math.PI - e) + auraSpin;
      const ex = Math.cos(a) * mrx * 1.42;
      const ey = Math.sin(a) * mry * 1.42;
      ctx.beginPath();
      ctx.ellipse(ex, ey, 0.9, 0.6, 0, 0, Math.PI * 2);
      ctx.fillStyle = pal.spark;
      ctx.fill();
    }
  }

  ctx.beginPath();
  ctx.ellipse(0, 0, mrx * 0.62, mry * 0.62, 0, Math.PI * 1.15 + spin * 0.35, Math.PI * 1.62 + spin * 0.35);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.restore();
}

/* ═══════════════════════ 4. 传送阵 ═══════════════════════ */

export function paintTeleportFormation(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const pal = PALETTES.teleport;
  const ca = cultAnim(opts);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  const w = CELL_HALF_W - 1.0, h = CELL_HALF_D - 0.8;
  formationGround(ctx, pal, w, h, [0.72, 2.28, 3.56]);
  floatingRunes(ctx, pal, w, h, [
    [-1.1, -15.0, 2.0, 0.72],
    [0.2, -18.0, 2.5, 0.92],
    [1.5, -13.5, 1.8, 0.64],
    [2.9, -16.5, 2.2, 0.8],
    [4.3, -12.5, 1.6, 0.56],
  ], ca);

  const vortexSpin = ca.active ? ca.t * 0.95 : 0;
  const drawSpiral = (sgn: number): void => {
    const steps = 34;
    let px = 0, py = 0;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const ang = sgn * t * Math.PI * 2.4 + vortexSpin;
      const rad = t * 6.4;
      const nx = Math.cos(ang) * rad;
      const ny = Math.sin(ang) * rad * (h / w) * 1.5;
      if (i > 1) seg(ctx, px, py, nx, ny, pal.core, 1.0 - t * 0.5);
      px = nx; py = ny;
    }
  };
  drawSpiral(1);
  drawSpiral(-1);

  const eyePulse = ca.active ? 1 + 0.14 * ca.breath : 1;
  ctx.beginPath();
  ctx.ellipse(0, 0, 2.2 * eyePulse, 1.5 * eyePulse, 0, 0, Math.PI * 2);
  ctx.fillStyle = pal.glow;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 0, 1.1 * eyePulse, 0.75 * eyePulse, 0, 0, Math.PI * 2);
  ctx.fillStyle = pal.core;
  ctx.fill();

  // 外圈三粒灵光沿传送阵匀速流转
  const dotSpin = ca.active ? ca.t * 1.15 : 0;
  for (const ang0 of [-0.5, 2.1, 4.4]) {
    const ang = ang0 + dotSpin;
    const rx = Math.cos(ang) * w * 0.72;
    const ry = Math.sin(ang) * h * 0.72;
    ctx.beginPath();
    ctx.ellipse(rx, ry, 1.3, 0.9, 0, 0, Math.PI * 2);
    ctx.fillStyle = pal.spark;
    ctx.fill();
  }

  ctx.restore();
}
