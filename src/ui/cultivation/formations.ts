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
): void {
  for (const [ang, lift, size, alpha] of items) {
    const x = Math.cos(ang) * w * 0.56;
    // 轨道也是椭圆的：要压扁，跟着地面的透视
    const y = Math.sin(ang) * h * 0.44 + lift;
    /*
     * 一个"符"：三笔（一竖 + 两横），不写字，只给"这是个符号"的意思。
     *
     * ⚠️ 第一版 size 1.6~2.5、线宽 0.5~0.75、alpha 0.56~0.92，
     * 实机上缩成一团，像飞虫。现在整体放大 1.6 倍、线宽提到 1.0 以上，
     * 而且要**带一道亮边**（`pal.core` 打底 + 白色芯），才看得出是符。
     */
    const col = pal.core;
    const hi = `rgba(255, 255, 255, ${Math.min(1, alpha + 0.25)})`;
    const lw = Math.max(1.0, size * 0.42);
    // 先画一道稍粗的底色（让符有"实体感"）
    seg(ctx, x, y - size, x, y + size, col, lw + 0.7);
    seg(ctx, x - size * 1.0, y - size * 0.45, x + size * 1.0, y - size * 0.45, col, lw + 0.5);
    seg(ctx, x - size * 0.7, y + size * 0.55, x + size * 0.7, y + size * 0.55, col, lw + 0.5);
    // 再画白色芯（提亮）
    seg(ctx, x, y - size, x, y + size, hi, lw * 0.6);
    seg(ctx, x - size * 1.0, y - size * 0.45, x + size * 1.0, y - size * 0.45, hi, lw * 0.45);
    seg(ctx, x - size * 0.7, y + size * 0.55, x + size * 0.7, y + size * 0.55, hi, lw * 0.45);
    // 符下面一点光晕（让它"浮着"）
    ctx.beginPath();
    ctx.ellipse(x, y, size * 1.5, size * 0.9, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.1})`;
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
  formationGround(ctx, pal, w, h, [0.58, 2.12, 3.34]);
  // 飘浮的符文：四个，绕着中心，位置错开（不要对称——对称会显假）
  floatingRunes(ctx, pal, w, h, [
    [-0.75, -13.5, 2.0, 0.8],
    [0.55, -16.0, 2.4, 0.9],
    [2.3, -11.5, 1.7, 0.62],
    [3.6, -15.0, 2.1, 0.72],
  ]);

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
  formationGround(ctx, pal, w, h, [1.42, 2.66, 3.88]);
  floatingRunes(ctx, pal, w, h, [
    [-0.9, -14.0, 2.1, 0.78],
    [0.35, -17.5, 2.5, 0.9],
    [1.9, -12.5, 1.8, 0.66],
    [3.3, -15.8, 2.0, 0.7],
    [4.6, -13.0, 1.6, 0.58],
  ]);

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
 * 守御阵：**八卦镜 + 罡气环**。
 *
 * 用户 2026-12-13：「守御阵的"盾牌"有些怪，后来觉得是不够中式，
 * 但是我没有想到如何变得更加"修真"。」
 *
 * 想出这个替换的过程记在这里，因为它是一次**从西式符号到中式符号**的翻译：
 *
 *   盾牌的语义 = "挡住攻击" —— 这是对的，不用换。
 *   但"盾"本身是**西式骑士的符号**，在修真语境里没有出处。
 *
 *   中文里"挡住"的对应物是什么？——**镜子**。
 *     · 铜镜照妖、八卦镜镇宅辟邪，"以镜挡煞"是民间和道门都有的东西；
 *     · 镜子挡攻击的方式是**反弹**（照回去），比"硬扛"更"修真"；
 *     · 而且镜子天生是**圆的**，画在菱形阵里立刻打破了"方方的"的感觉。
 *
 *   所以：盾 → **八卦镜**（圆镜 + 镜钮 + 八条卦爻刻线 + 外一圈罡气弧）。
 *
 * 具体画法（由内到外）：
 *   ① 镜钮（中心一个小圆，镜的把手）
 *   ② 镜面（椭圆，因为躺在地上，要跟着地面压扁）
 *   ③ 八卦刻线：八条短线从镜钮射到镜沿，长短交替（爻的示意）
 *   ④ **罡气**：镜外一圈圆弧，两段，不是完整环——像气流裹着镜子
 *   ⑤ 镜面上的一点反光（证明它是"镜"，不是纹章）
 */
export function paintGuardFormation(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const pal = PALETTES.guard;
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
  ]);

  /*
   * ② 镜面：椭圆（躺在地上，必须跟着地面压扁）。
   * 半径 6.2 / 4.4 —— 比原来的盾（宽 5.6、高 7.0）更"圆"，
   * 这是打破方形感的主要一步。
   */
  const mrx = 6.4, mry = 4.5;

  // 镜面填充（淡淡的一层，像铜镜的底色）
  ctx.beginPath();
  ctx.ellipse(0, 0, mrx, mry, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(150, 196, 198, 0.22)';
  ctx.fill();
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // 内圈（镜的内沿，铜镜都有一圈）
  ctx.beginPath();
  ctx.ellipse(0, 0, mrx * 0.82, mry * 0.82, 0, 0, Math.PI * 2);
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 0.55;
  ctx.stroke();

  /*
   * ③ 八卦刻线：八条短线从内沿射到外沿，长短交替。
   * 不画真的卦象（一格大小画不清），只给"八条放射的刻线"这个意思——
   * 这是"八卦镜"在一格里唯一能成立的表现方式。
   */
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const r0 = 0.84, r1 = i % 2 === 0 ? 0.97 : 0.9;
    seg(ctx, Math.cos(a) * mrx * r0, Math.sin(a) * mry * r0,
      Math.cos(a) * mrx * r1, Math.sin(a) * mry * r1, pal.core, 0.75);
  }

  // ① 镜钮：中心一个小圆（镜的把手，也是"阵眼"）
  ctx.beginPath();
  ctx.ellipse(0, 0, 1.8, 1.25, 0, 0, Math.PI * 2);
  ctx.fillStyle = pal.core;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.8, 0.56, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fill();

  /*
   * ④ 罡气：镜外两段圆弧（左右各一大段），不是完整环。
   * 完整环就成"靶子"了；断开的弧才像"气流裹着镜子在转"。
   */
  for (const sgn of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse(0, 0, mrx * 1.42, mry * 1.42, 0,
      sgn > 0 ? -1.05 : Math.PI - 0.55, sgn > 0 ? 1.05 : Math.PI + 0.55);
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 0.6;
    ctx.stroke();
    // 弧末梢一点点亮（气流甩出去的尾巴）
    for (const e of [-1.05, 1.05]) {
      const a = sgn > 0 ? e : Math.PI - e;
      const ex = Math.cos(a) * mrx * 1.42;
      const ey = Math.sin(a) * mry * 1.42;
      ctx.beginPath();
      ctx.ellipse(ex, ey, 0.9, 0.6, 0, 0, Math.PI * 2);
      ctx.fillStyle = pal.spark;
      ctx.fill();
    }
  }

  /*
   * ⑤ 反光：镜面左上一条短弧（证明是"镜"而非"纹章"）。
   * 没有这一笔，镜子就是个圆盘；有了它，才有"能照"的意思。
   */
  ctx.beginPath();
  ctx.ellipse(0, 0, mrx * 0.62, mry * 0.62, 0, Math.PI * 1.15, Math.PI * 1.62);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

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
  formationGround(ctx, pal, w, h, [0.72, 2.28, 3.56]);
  floatingRunes(ctx, pal, w, h, [
    [-1.1, -15.0, 2.0, 0.72],
    [0.2, -18.0, 2.5, 0.92],
    [1.5, -13.5, 1.8, 0.64],
    [2.9, -16.5, 2.2, 0.8],
    [4.3, -12.5, 1.6, 0.56],
  ]);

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
