/**
 * 黑暗动乱扩展 · **公用暗影条**（缠在单位身上的暗影）。
 *
 * ── 为什么单独抽出来（作者 2026-12-13）──────────────────────────
 *
 * 作者：「暗影卫需要加一些**和眷属 3 个一样的暗影条**表示其暗影属性。」
 *
 * 现在要用的地方：
 *   · 眷属三件（3 / 5 / 5 条）
 *   · **暗影卫**（3~4 条，表示"烧暗影的机关"）
 *   · 以后任何"沾暗影"的单位
 *
 * > 两者都沾暗影，都用"缠在身上的条"来表达。
 * > **同一个包里的同一件事，用同一种画法。**
 *
 * ⚠️ 这个文件**只依赖 canvas 的 ctx**，不 import 任何骨骼/血肉/青铜的东西。
 */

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
export function paintShadowStrand(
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
