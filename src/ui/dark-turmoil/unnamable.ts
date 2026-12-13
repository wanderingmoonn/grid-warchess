/**
 * 黑暗动乱扩展 · 诡异系三兵（黑蝗 / 黑茧 / 诡异）。
 *
 * ── 设定（`dark-turmoil-packs.ts` §八 · 2100~2360 行）────────────────
 *
 *   「黑蝗、黑茧、诡异：它们**不属于影/血/骨任何一支**，
 *     但都是同一个源头漏出来的东西。
 *     三者之间有一条链：**黑蝗聚成团 → 结茧 → 升华成影主或血核**。
 *     也就是说这三是**"给另外三支供料"**的。」
 *
 * ── 这一组最重要的认识：**它们不是敌人，是"原料"** ──────────────────
 *
 *   黑蝗 = 零件（会繁殖、会结成茧）
 *   黑茧 = 半成品（不动、等着升华）
 *   诡异 = 废料（源头直接漏出来的）
 *
 * **三个都不该长得"完整"** —— 因为它们都还没变成最终的东西。
 *
 * ── 作者 2026-12-13 定的四条 ──────────────────────────────────────
 *
 *   ① **「无形」不是美术问题**（引擎层 `hidden` 决定渲不渲染，画笔不会被调用）
 *   ② **黑茧抄魔龙卵的画法**（`paintDragonEgg`），材质换成茧、色调黑红
 *   ③ **黑蝗用点点表现**（太小，画细节白费）
 *   ④ **诡异不需要额外动效**（"隐形/现形"本身就是它的动）
 *
 * ── 色板 ─────────────────────────────────────────────────────────
 *
 * `palette.ts` 的 `ROT`（脏绿 → 虫褐）是已经定好的。
 * 但 `ROT.body`（#4a5a3a）在浅绿草地上**不够拉开**，
 * 所以主体用 `ROT.dark`（#222a1a，近黑墨绿）+ 黑红的血色调。
 * **色值一个都不改，只改"哪个色占多大面积"。**
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { EDGE } from './palette.ts';
import { paintVoidCloud } from './cloud.ts';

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

/** 一条线段（描边） */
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

/* ═════════════════════════════ 黑蝗 ═════════════════════════════ */

/**
 * 黑蝗：黑暗里爬出来的蝗虫。**单个几乎打不死人，成团就繁殖**（14 血 / 攻 1）。
 *
 * ── 作者：「黑蝗就用一些点点来体现吧，太小的东西本来就画不出细节。」──
 *
 * `ringRx` 只有 7.4（比别的兵小一圈），一格又只有 20 像素。
 * 画三对腿、画背壳的缝、画复眼——**在一个 7 像素的深色块上全是白费**。
 *
 * 所以要的不是"一只虫"，是**"一小撮在动的东西"**：
 *
 *   · **一组大小不一的点**（散开的一小团，不是整齐排列）
 *   · 两三笔**极短的腿**（暗示是活的，不用数得清）
 *   · **中间一点暗红**（这是这个包唯一允许的能量色，也让它从黑团里跳出来）
 *
 * ⚠️ 它在**空中层**（`flight: true`）。按作者定的"人形飞行单位共用黑云"，
 * 但它**不是人形**——所以**不挂黑云**，只保留一个很小的地面投影。
 */
export function paintBlackLocust(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  const AIR_H = 10;
  const t = opts.time ?? 0;

  /* ═══ ① 地面投影（很小——它在空中，且很轻） ═══ */
  ctx.beginPath();
  ctx.ellipse(0.3, opts.airborne ? AIR_H + 0.4 : 0.4, 2.6, 1.0, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(24,14,16,0.22)';
  ctx.fill();

  /*
   * ═══ ② 一撮点（本体）═══
   *
   * 十几个点，大小从 0.5 到 1.5，**中心密、外围稀**。
   * 位置略带抖动（不是整齐的圆），这样读成"一撮虫"而不是"一颗斑点"。
   */
  const body: Array<[number, number, number]> = [
    /* 中心的一坨（最实） */
    [0.0, -2.2, 1.45], [-1.5, -1.2, 1.2], [1.4, -1.4, 1.15],
    [-0.6, -3.4, 1.05], [0.9, -3.0, 0.95],
    /* 外圈（散开的，更小） */
    [-2.6, -2.6, 0.85], [2.4, -2.2, 0.8], [-2.0, -0.2, 0.7],
    [2.0, -0.4, 0.75], [-0.2, -0.6, 0.9],
    [0.4, -4.4, 0.6], [-1.2, -4.0, 0.55],
    /* 三粒飞出去的（"在动"的证据） */
    [3.2, -3.6, 0.5], [-3.4, -3.4, 0.45], [1.8, -4.8, 0.42],
  ];
  for (const [bx, by, r] of body) {
    /* 轻微浮动（只让最外那三粒动，整体不动——它是"一撮"，不是"一团雾"） */
    const drift = Math.abs(bx) > 2.8 ? Math.sin(t * 1.6 + bx) * 0.5 : 0;
    ctx.beginPath();
    ctx.arc(bx + drift, by + drift * 0.4, r, 0, Math.PI * 2);
    /* 中心深、边缘略亮（有体积，不是平涂） */
    const g = ctx.createRadialGradient(bx + drift - r * 0.3, by + drift * 0.4 - r * 0.3, 0.1, bx + drift, by + drift * 0.4, r * 1.15);
    g.addColorStop(0, '#3a3a42');
    g.addColorStop(0.6, '#1e1c24');
    g.addColorStop(1, '#12101a');
    ctx.fillStyle = g;
    ctx.fill();
  }

  /*
   * ═══ ③ 三笔短腿（暗示"是活的"，不用数得清）═══
   *
   * 长度 1.2~1.6，**从点团的下缘往外伸**。
   * 太少 = 一坨泥；太多 = 蜘蛛（那就成"小怪"了，不是"一撮虫"）。
   */
  for (const [x0, y0, x1, y1] of [
    [-2.2, -1.6, -3.6, -0.2],
    [0.2, -0.7, -0.4, 0.9],
    [2.0, -1.8, 3.2, -0.6],
  ] as const) {
    line(ctx, x0, y0, x1, y1, '#14121a', 0.55);
  }

  /*
   * ═══ ④ 一点暗红（让它从黑团里跳出来）═══
   *
   * 位置在中心偏上（"头"应该在的那边），很小。
   * 这是**唯一**的亮点——黑蝗不能有第二个亮点，否则读成"两只虫"。
   */
  ctx.beginPath();
  ctx.arc(0.3, -2.6, 0.62, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(176,40,34,0.92)';
  ctx.fill();
  /* 外围一圈极淡的红（空气感，不是光效） */
  ctx.beginPath();
  ctx.arc(0.3, -2.6, 1.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(150,28,28,0.16)';
  ctx.fill();

  ctx.restore();
}

/* ═════════════════════════════ 黑茧 ═════════════════════════════ */

/**
 * 黑茧：**黑暗结晶，不会动的炮台。血厚甲高，等着升华**（200 血 / 甲 14 / 射程 5）。
 *
 * ── 作者：「黑茧就抄一下奇想扩展包的魔龙卵的绘制方法，但是材质体现茧，色调黑红。」──
 *
 * 抄的是 `paintDragonEgg`（`angled-units-fantasy-era56.ts` 942 行）的**结构**：
 *
 *   ① 地面阴影
 *   ② 底座椭圆 + 环
 *   ③ 后排两根刺
 *   ④ **卵形本体**（径向渐变的饱满卵）
 *   ⑤ **裂纹 + 底部束带**
 *
 * ── 但材质完全不一样 ────────────────────────────────────────────
 *
 * | | 魔龙卵 | 黑茧 |
 * |---|---|---|
 * | 壳 | **光滑的黑曜石**（大块渐变、反光） | **纤维缠出来的粗糙壳**（一道道缠纹） |
 * | 裂缝 | 紫红的"魔力裂隙"（发光的线） | **黑红的裂口**（肉感的、要破开） |
 * | 刺 | 黑曜岩晶刺 | **两根干枯的肢**（已经长出来、但还没成型） |
 *
 * > **"硬壳"和"有机"的差别全在表面**：
 * > 光滑 = 石头；**有一道道缠纹 = 茧**。
 * > 所以这里不画大渐变，画**一圈圈的缠绕线**。
 *
 * ── 日志给的关键信息：「黑茧化开，把……整个吞了进去」────────────────
 *
 * 它是**"吞"的容器**。所以裂口里要有东西（暗红的内壁），
 * 让它读成"这个壳里装着什么"，而不是"一块石头"。
 */
export function paintBlackCocoon(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  /* ═══ ① 地面阴影 ═══ */
  ctx.beginPath();
  ctx.ellipse(0.6, 1.2, 8.4, 3.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(22,12,16,0.34)';
  ctx.fill();

  /*
   * ═══ ② 底座（照魔龙卵的"坑 + 环"）═══
   *
   * 魔龙卵是一个焦石坑；黑茧是**压在血肉/暗影里的一滩**。
   * 所以底座不是"环"，是**一圈渗开的东西**。
   */
  {
    const g = ctx.createRadialGradient(0.4, 0.6, 0.6, 0.4, 0.6, 8.0);
    g.addColorStop(0, 'rgba(78,16,22,0.62)');
    g.addColorStop(0.6, 'rgba(56,12,20,0.34)');
    g.addColorStop(1, 'rgba(36,8,14,0)');
    ctx.beginPath();
    ctx.ellipse(0.4, 0.6, 8.0, 3.0, 0, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }
  /* 底座的暗边（压住地面，让它"坐"下去） */
  ctx.beginPath();
  ctx.ellipse(0.4, 0.2, 6.6, 2.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(18,8,12,0.5)';
  ctx.fill();

  /*
   * ═══ ③ 后排两根"干枯的肢"（照魔龙卵的后排刺，但换成肢）═══
   *
   * 这两根是**已经长出来、但没长成**的东西——
   * 它既是"这是活的"，也呼应"它要升华成别的东西"。
   */
  for (const [x0, x1, tipY, x2] of [
    [-8.2, -10.6, -9.4, -7.0] as const,
    [8.0, 10.4, -9.0, 6.8] as const,
  ]) {
    poly(ctx, [
      [x0, 0.2], [x2, 0.2], [x1, tipY], [(x1 + x2) / 2, tipY - 0.9],
    ], '#241a20', EDGE, 0.45);
    /* 肢上的暗红（它还没死透） */
    ctx.beginPath();
    ctx.ellipse((x1 + x2) / 2, tipY * 0.75, 0.55, 1.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(140,32,32,0.4)';
    ctx.fill();
  }

  /*
   * ═══ ④ 茧壳本体（照魔龙卵的卵形，但表面是缠纹）═══
   *
   * 形状照抄（饱满卵形，下宽上收），
   * **填充用径向渐变打底 + 一层层缠绕线**。
   */
  {
    const g = ctx.createRadialGradient(-2.6, -13.0, 1.6, 0.4, -9.8, 11.6);
    g.addColorStop(0, '#40282e');      /* 左上受光（带血色的棕） */
    g.addColorStop(0.5, '#26181e');
    g.addColorStop(1, '#140c11');
    ctx.beginPath();
    ctx.moveTo(-7.4, -0.2);
    ctx.bezierCurveTo(-8.6, -9.2, -4.8, -18.0, 0.4, -18.4);
    ctx.bezierCurveTo(5.6, -18.0, 8.8, -9.2, 7.6, -0.2);
    ctx.quadraticCurveTo(0.2, 2.2, -7.4, -0.2);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
  }

  /*
   * **缠绕纹**：这是"茧"和"石头"的唯一区别。
   *
   * 魔龙卵是光滑的（一大块渐变 + 反光）；
   * 茧是**一圈圈丝缠出来的**——所以要有一道道横向/斜向的线。
   *
   * ⚠️ 线的**间距不等、粗细不等**（真的缠绕不会均匀）。
   */
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-7.4, -0.2);
  ctx.bezierCurveTo(-8.6, -9.2, -4.8, -18.0, 0.4, -18.4);
  ctx.bezierCurveTo(5.6, -18.0, 8.8, -9.2, 7.6, -0.2);
  ctx.quadraticCurveTo(0.2, 2.2, -7.4, -0.2);
  ctx.closePath();
  ctx.clip();
  for (const [y0, dy, w, a] of [
    [-2.4, 1.6, 0.42, 0.30],
    [-4.6, -2.0, 0.34, 0.26],
    [-6.2, 1.2, 0.46, 0.32],
    [-8.4, -1.6, 0.36, 0.24],
    [-10.2, 1.8, 0.40, 0.28],
    [-12.4, -1.2, 0.32, 0.22],
    [-14.2, 1.4, 0.38, 0.26],
    [-16.0, -0.8, 0.3, 0.18],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(-9.0, y0);
    ctx.bezierCurveTo(-4.0, y0 + dy, 3.0, y0 + dy * 1.3, 9.0, y0 + dy * 0.4);
    ctx.strokeStyle = `rgba(86,54,58,${a})`;
    ctx.lineWidth = w;
    ctx.stroke();
  }
  ctx.restore();

  /* 壳的外轮廓（压在缠纹上，让边界清楚） */
  ctx.beginPath();
  ctx.moveTo(-7.4, -0.2);
  ctx.bezierCurveTo(-8.6, -9.2, -4.8, -18.0, 0.4, -18.4);
  ctx.bezierCurveTo(5.6, -18.0, 8.8, -9.2, 7.6, -0.2);
  ctx.quadraticCurveTo(0.2, 2.2, -7.4, -0.2);
  ctx.closePath();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.65;
  ctx.stroke();

  /*
   * ═══ ⑤ 裂口（照魔龙卵的裂隙，但换成"要破开"的黑红）═══
   *
   * 魔龙卵是**发光的紫红细线**（魔力在动）。
   * 黑茧是**肉感的裂口**——有宽度、有暗红的内壁、边缘翻起来。
   */
  {
    /* 主裂口：从上往下的一大道 */
    ctx.beginPath();
    ctx.moveTo(0.0, -16.6);
    ctx.bezierCurveTo(1.6, -14.0, -1.4, -11.4, 1.2, -8.6);
    ctx.bezierCurveTo(2.6, -6.4, 0.4, -4.2, 1.6, -2.0);
    /* 回程（另一侧），做出"宽度" */
    ctx.bezierCurveTo(2.8, -4.4, 3.6, -6.8, 2.4, -9.0);
    ctx.bezierCurveTo(0.4, -11.8, 3.0, -14.2, 1.2, -16.4);
    ctx.closePath();
    /* 内壁：暗红，有深有浅（不是纯色） */
    const g = ctx.createLinearGradient(0, -16.6, 1.6, -2.0);
    g.addColorStop(0, 'rgba(150,40,38,0.9)');
    g.addColorStop(0.5, 'rgba(96,20,26,0.95)');
    g.addColorStop(1, 'rgba(56,10,16,0.9)');
    ctx.fillStyle = g;
    ctx.fill();
    /* 裂口边缘：上沿亮、下沿暗（翻起来的唇） */
    ctx.beginPath();
    ctx.moveTo(0.0, -16.6);
    ctx.bezierCurveTo(1.6, -14.0, -1.4, -11.4, 1.2, -8.6);
    ctx.bezierCurveTo(2.6, -6.4, 0.4, -4.2, 1.6, -2.0);
    ctx.strokeStyle = 'rgba(206,96,88,0.5)';
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }
  /* 两条小裂（从主裂分出去的，让它不"单一"） */
  for (const [x0, y0, cx, cy, x1, y1, w] of [
    [-0.6, -12.4, -3.2, -11.0, -4.6, -9.2, 0.55],
    [2.0, -7.4, 4.2, -6.6, 5.4, -5.2, 0.45],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.strokeStyle = 'rgba(120,28,32,0.75)';
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  /*
   * ═══ ⑥ 底部束带（照魔龙卵的晶石束带）═══
   *
   * 魔龙卵是"阵营晶石"；黑茧是**几根缠紧的丝**——
   * 这是"茧口"的位置，也是它"底下固定在哪儿"的交代。
   */
  for (const [y, a, w] of [
    [0.4, 0.5, 0.55],
    [-1.6, 0.38, 0.45],
    [-3.0, 0.26, 0.38],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(-7.2, y - 0.4);
    ctx.quadraticCurveTo(0, y + 0.8, 7.4, y - 0.6);
    ctx.strokeStyle = `rgba(20,10,14,${a})`;
    ctx.lineWidth = w;
    ctx.stroke();
  }

  /* ═══ ⑦ 壳面高光（左上，一小块——不画大渐变，那是石头） ═══ */
  ctx.beginPath();
  ctx.ellipse(-3.4, -13.6, 1.9, 1.3, -0.35, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(150,110,112,0.24)';
  ctx.fill();

  ctx.restore();
}

/* ═════════════════════════════ 诡异 ═════════════════════════════ */

/**
 * 诡异：**不可言说之物**。看不见、跳得远、打完就跑（60 血 / 攻 12 / 移 5）。
 *
 * ── `ART-AUDIT` 有一句很好的话 ────────────────────────────────────
 *
 * 「"诡异"是五个套里**唯一可以"画不清楚"**的——它就该让人看不出是什么。
 *   用几个互相矛盾的形状叠起来（人的肩 + 虫的腿 + 一张脸）。」
 *
 * ── 作者：「诡异也不需要额外动效。」────────────────────────────────
 *
 * 它已经有「无形/现形」这个机制（引擎层），**现形本身就是一个"动"**。
 * 美术再加一层动效会叠床架屋——两条动效叠在一起，
 * 玩家读成"它在抖"，而不是"它在现形"。
 *
 * ── 画法：**一堆对不上的形状 + 唯一清楚的一点** ─────────────────────
 *
 *   · 头的位置：**一团不清楚的黑**（不是头）
 *   · 肩：宽得不合理
 *   · 腿：**2 或 3 条**（数不清）
 *   · **全身只有一处是清楚的：一只眼睛（一点绿光）**
 *
 * > "一只眼睛"是关键：在一堆说不清的形状里，只有一个点是对焦的，
 * > 玩家会盯着那个点——**那是它"在看你"的唯一证据**。
 *
 * 这一点同时也说明它是**活的**（不是"一团雾"）。
 */
export function paintUnnamable(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  const AIR_H = 10;
  const air = opts.airborne;

  /* ═══ ① 影子 / 黑云（它是人形飞行单位，用公用黑云）═══ */
  if (air) {
    ctx.beginPath();
    ctx.ellipse(0.4, AIR_H + 0.6, 4.0, 1.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(22,8,16,0.2)';
    ctx.fill();
    /* 人形飞行单位共用同一朵黑云（作者定：不用缩放） */
    paintVoidCloud(ctx);
  } else {
    ctx.beginPath();
    ctx.ellipse(0.4, 0.5, 5.2, 1.9, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(26,10,18,0.36)';
    ctx.fill();
  }

  /*
   * ═══ ② 本体：**几个互相矛盾的形状** ═══
   *
   * 顺序是从后往前：后面的暗、前面的略亮。
   * 每一个形状**单独看都像点什么**，叠在一起就不对了——这就是"诡异"。
   */

  /* ① 身后一团：像一团云，但边缘有棱（不是圆的） */
  {
    const g = ctx.createRadialGradient(-1.2, -10.0, 0.8, -0.4, -9.4, 7.4);
    g.addColorStop(0, 'rgba(54,44,62,0.72)');
    g.addColorStop(1, 'rgba(22,16,32,0)');
    ctx.beginPath();
    ctx.moveTo(-6.4, -5.2);
    ctx.bezierCurveTo(-7.8, -11.0, -4.2, -15.4, 0.2, -15.0);
    ctx.bezierCurveTo(4.0, -14.6, 6.2, -10.4, 5.0, -5.6);
    ctx.lineTo(2.4, -3.4);
    ctx.lineTo(-3.0, -3.6);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
  }

  /* ② 宽得不合理的"肩"（一条横的、两头翘的形状） */
  poly(ctx, [
    [-5.4, -12.6], [-1.0, -13.8], [4.8, -12.2], [6.2, -10.2],
    [3.4, -8.6], [-1.6, -9.4], [-6.0, -10.4],
  ], '#2a2232', EDGE, 0.4);

  /* ③ 躯干：一坨**竖着的**肉（和宽肩矛盾） */
  poly(ctx, [
    [-2.6, -9.0], [2.0, -9.4], [2.4, -3.6], [-0.4, -2.4], [-3.0, -4.2],
  ], '#241c2c', EDGE, 0.42);

  /* ④ 腿：**三条**（数不清——这是"不对"最直接的地方） */
  for (const [x0, y0, x1, y1, w] of [
    [-2.2, -3.4, -3.6, 0.6, 1.3],
    [0.4, -2.8, 0.0, 0.8, 1.5],
    [1.8, -3.6, 3.4, 0.4, 1.1],
  ] as const) {
    line(ctx, x0, y0, x1, y1, '#1e1826', w);
  }
  /* 三只脚（三个小的暗块，确认"是三条腿"） */
  for (const [fx, fy] of [[-3.7, 0.7], [0.0, 0.9], [3.5, 0.5]] as const) {
    ctx.beginPath();
    ctx.ellipse(fx, fy, 1.0, 0.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#181220';
    ctx.fill();
  }

  /*
   * ⑤ **头：一团不清楚的黑**（不是头）
   *
   * 这是"画不清楚"的核心——别的地方还能认出个大概，
   * 头这里**故意什么都不给**。玩家会本能地去那个位置找脸，找不到。.
   */
  {
    const g = ctx.createRadialGradient(0.4, -15.4, 0.4, 0.2, -15.0, 3.4);
    g.addColorStop(0, 'rgba(14,10,22,0.98)');
    g.addColorStop(0.55, 'rgba(18,14,28,0.85)');
    g.addColorStop(1, 'rgba(22,18,34,0)');
    ctx.beginPath();
    ctx.ellipse(0.2, -15.0, 3.2, 3.0, 0.12, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }

  /* ⑥ 从"头"伸出来的一根（像角又像肢，两种都不像） */
  poly(ctx, [
    [1.6, -16.6], [2.6, -16.2], [4.4, -19.4], [3.4, -19.6],
  ], '#251d2e', EDGE, 0.35);

  /*
   * ⑦ **唯一清楚的一点：一只眼睛**
   *
   * 位置在"头"那团黑的偏右（面朝方向）。
   * **必须画得比周围都清楚**——一个小而硬的椭圆，中间一点更亮的。
   *
   * 颜色用**腐绿**（`ROT.glow`，#9aa860）：
   * 这是这一组唯一的绿，也让它和影系（暗红）、血系（酒红）一眼分开。
   */
  {
    /* 外圈：一点点绿雾（范围） */
    const g = ctx.createRadialGradient(1.5, -15.2, 0.2, 1.5, -15.2, 2.4);
    g.addColorStop(0, 'rgba(154,168,96,0.45)');
    g.addColorStop(1, 'rgba(120,140,70,0)');
    ctx.beginPath();
    ctx.arc(1.5, -15.2, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    /* 眼睛本体：硬的、清楚的 */
    ctx.beginPath();
    ctx.ellipse(1.5, -15.2, 0.92, 0.74, 0.16, 0, Math.PI * 2);
    ctx.fillStyle = '#8a9a52';
    ctx.fill();
    ctx.strokeStyle = '#2a3018';
    ctx.lineWidth = 0.4;
    ctx.stroke();
    /* 瞳：一道竖的黑（竖瞳 = 非人） */
    ctx.beginPath();
    ctx.ellipse(1.5, -15.2, 0.24, 0.6, 0.16, 0, Math.PI * 2);
    ctx.fillStyle = '#0e1208';
    ctx.fill();
    /* 一点高光（有高光才是"眼球"，不是"一个绿点"） */
    ctx.beginPath();
    ctx.arc(1.72, -15.45, 0.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(232,244,200,0.9)';
    ctx.fill();
  }

  ctx.restore();
}
