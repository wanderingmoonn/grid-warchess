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
  /*
   * ⚠️ **要点在散**（2026-12-13 作者：「黑蝗再散开一些」）。
   *
   * 第一版 15 个点挤在半径 3.5 里，读成"一小坨泥"。
   * 现在铺开到半径 **6.5**，而且**外圈的点更小、更稀**——
   * 散开的边缘比密集的中心更能说明"这是一群"，而不是"一个东西"。
   */
  const body: Array<[number, number, number]> = [
    /* 中心的一小撮（不再那么大） */
    [0.0, -2.2, 1.15], [-1.3, -1.3, 1.0], [1.2, -1.5, 0.95],
    [-0.5, -3.3, 0.85], [0.8, -2.9, 0.8],
    /* 中间一圈 */
    [-2.8, -2.9, 0.75], [2.6, -2.4, 0.72], [-2.2, -0.5, 0.62],
    [2.2, -0.7, 0.65], [-0.2, -0.9, 0.7], [0.5, -4.4, 0.6],
    [-1.4, -4.2, 0.55], [1.8, -4.6, 0.52],
    /* **外圈：散得最开的一圈**（小、稀，这是"散"的证据） */
    [-4.4, -3.6, 0.45], [4.2, -3.2, 0.42], [-3.8, -1.2, 0.4],
    [3.6, -0.9, 0.38], [-3.2, -5.2, 0.36], [3.0, -5.4, 0.34],
    [-5.4, -0.6, 0.3], [5.2, -1.8, 0.28], [0.2, -6.2, 0.32],
    [-1.8, -5.8, 0.28], [2.2, -6.0, 0.26],
  ];
  for (const [bx, by, r] of body) {
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    /* 中心深、边缘略亮（有体积，不是平涂） */
    const g = ctx.createRadialGradient(bx - r * 0.3, by - r * 0.3, 0.1, bx, by, r * 1.15);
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
   * ═══ ③ 后排两根"干枯的肢"（照魔龙卵的后排刺）═══
   *
   * ⚠️ **不能画成倒三角**（2026-12-13 作者：「这个后排刺看着怪怪的，
   *    刺为什么是倒三角形」）。
   *
   * 我第一版的四点是「底边两点 + 顶端收成一个尖」——
   * 但底边太宽（3.4）、顶端太尖，就成了**一个倒过来的三角**。
   * 倒三角读起来是"旗子/箭头"，不是"刺"。
   *
   * 刺的正确形状：**从底往上逐渐收细，而且带一点弯**。
   * 用两条**贝塞尔曲线**做出粗细变化：
   *   底部宽 1.8 → 中段 1.1 → 尖部收到 0.1
   * 弯的方向**往外**（像被风吹过），这样也呼应"它在往那个方向长"。
   */
  for (const [bx, dir] of [[-7.2, -1], [7.0, 1]] as const) {
    const tipX = bx + dir * 2.6;
    const tipY = -10.6;
    /* 左侧沿（从底到尖） */
    ctx.beginPath();
    ctx.moveTo(bx - dir * 0.9, 0.4);
    ctx.bezierCurveTo(bx - dir * 1.15, -4.0, tipX - dir * 0.8, -7.6, tipX, tipY);
    /* 右侧沿（从尖回到底）——比左侧收得更快，形成"单边粗" */
    ctx.bezierCurveTo(tipX - dir * 0.15, -7.2, bx + dir * 0.55, -3.4, bx + dir * 0.9, 0.4);
    ctx.closePath();
    ctx.fillStyle = '#241a20';
    ctx.fill();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 0.42;
    ctx.stroke();
    /* 尖上的一点暗红（它还没死透） */
    ctx.beginPath();
    ctx.ellipse(tipX - dir * 0.3, tipY + 1.6, 0.4, 1.1, dir * 0.18, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(140,32,32,0.38)';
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

  /* ═══ ① 影子 / 黑云（人形飞行单位，共用公用黑云）═══ */
  if (air) {
    ctx.beginPath();
    ctx.ellipse(0.4, AIR_H + 0.6, 4.0, 1.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(22,8,16,0.2)';
    ctx.fill();
    paintVoidCloud(ctx);
  } else {
    ctx.beginPath();
    ctx.ellipse(0.4, 0.5, 5.2, 1.9, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(26,10,18,0.36)';
    ctx.fill();
  }

  /*
   * ══════════════════════════════════════════════════════════════
   *  **诡异：一个"比例全都不对"的人形**（2026-12-13 第三版）
   *
   *  作者：「这个诡异现在看上去不是诡异感，而是涂鸦感受，反而之前那个轮廓更诡异一些。
   *         直接画成**高度左右对称的，没有描边的，暗绿脏绿的，
   *         头大肩宽身短腿长手臂长**的人形。」
   * ══════════════════════════════════════════════════════════════
   *
   * ── 第二版为什么成了"涂鸦感" ────────────────────────────────────
   *
   * 我上一版用了：
   *   · **1.15 的硬黑描边** + **miter 尖角**  → 这是**绘画痕迹**
   *   · 折线拼出来的轮廓                → 折线是"画出来的"
   *
   * **描边=涂鸦**：涂鸦的标志就是"有轮廓线"。
   * 而且尖角折线让它看起来像"手画的贴纸"，不是"一个东西"。
   *
   * ── 第三版：**去掉描边，让它自己成为形状** ──────────────────────
   *
   *   · **没有任何描边**（纯色块，边缘就是形状的边界）
   *   · **高度左右对称**（不是"歪"，是"对得过分整齐"）
   *   · 用**曲线**而不是折线（肉是有弧度的，折线是画出来的）
   *   · 颜色**暗绿脏绿**（比上一版的亮绿沉下去）
   *
   * ── 诡异感从"比例"来，不从"画法"来 ────────────────────────────
   *
   *   头**太大**（占身高 1/3，正常是 1/7~1/8）
   *   肩**太宽**（比胯宽一倍多）
   *   身**太短**（肩到胯只有头的 1.2 倍）
   *   腿**太长**（占身高一半）
   *   手臂**太长**（垂到手以下、快到膝盖）
   *
   * **每一项都接近人，但没有一项是对的。**
   * 这和"多一条腿"不一样——多一条腿是"怪物"，比例不对是"**这东西不对劲**"。
   *
   * > 而且它是**左右完全对称**的：对称意味着"这不是活物"——
   * > 活的东西总有一点点不对称。太对称 = 像剪出来的 = 不对。
   */
  const FLAT = '#4a5a32';       /* 暗绿脏绿（比上一版沉） */
  const FLAT_DARK = '#3a4826';  /* 更深的一档，用在"该有阴影"的地方 */

  /*
   * ═══ 人形：**纯色块，无描边，左右对称** ═══
   *
   * 尺寸（局部坐标，脚底 y=0）：
   *   脚    0
   *   膝   -6.0
   *   胯   -11.0        （腿占总高 11/20，偏长）
   *   肩   -15.2        （肩到胯只有 4.2，**身短**）
   *   头顶 -20.4        （头高 5.2，占 1/4，**头大**）
   *   肩半宽 4.6        （胯半宽 2.6，**肩宽**）
   */
  const FOOT = 0;
  const KNEE = -6.0;
  const HIP = -11.0;
  const SHOULDER = -15.2;
  const TOP = -20.4;
  const HEAD_BOT = -16.2;
  const HIP_HALF = 2.6;
  const SHOULDER_HALF = 4.6;

  ctx.beginPath();
  /* 从头顶点开始，顺时针走**
   *
   * ⚠️ **全部用二次/贝塞尔曲线**，不用折线——
   * 折线是"画"出来的，曲线是"长"出来的。
   */
  /* 右侧：头顶 → 右太阳穴 → 右脸颊（头是个大的圆） */
  ctx.moveTo(0, TOP);
  ctx.bezierCurveTo(3.0, TOP + 0.2, 4.5, TOP + 2.4, 4.3, HEAD_BOT + 1.6);
  /* 下巴（小的收） */
  ctx.bezierCurveTo(4.0, HEAD_BOT + 0.4, 2.2, HEAD_BOT - 0.2, 1.2, HEAD_BOT - 0.1);
  /* 脖子（很细，和宽肩对比强烈） */
  ctx.lineTo(1.2, SHOULDER + 0.4);
  /* 右肩（一下子张开——头大肩宽的"宽"全在这里） */
  ctx.bezierCurveTo(3.0, SHOULDER + 0.1, SHOULDER_HALF, SHOULDER - 0.5, SHOULDER_HALF + 0.2, SHOULDER + 0.8);
  /* 右臂：**长**（垂到胯下），细 */
  ctx.bezierCurveTo(SHOULDER_HALF + 0.4, SHOULDER + 3.0, SHOULDER_HALF + 0.6, HIP + 1.2, SHOULDER_HALF + 0.1, HIP + 2.4);
  /* 手（尖的，一小块） */
  ctx.lineTo(SHOULDER_HALF - 0.5, HIP + 2.6);
  /* 手臂内侧回到腋下 */
  ctx.bezierCurveTo(SHOULDER_HALF - 1.0, HIP - 1.0, 3.2, SHOULDER + 3.4, 3.0, SHOULDER + 1.6);
  /* 右侧身：**短**（肩到胯只有 4.2） */
  ctx.bezierCurveTo(2.9, SHOULDER + 2.6, 2.8, HIP + 0.6, HIP_HALF, HIP);
  /* 右胯 → 右腿外侧（腿长） */
  ctx.bezierCurveTo(HIP_HALF - 0.2, HIP - 3.0, 2.2, KNEE + 1.0, 2.0, KNEE);
  ctx.bezierCurveTo(1.9, KNEE - 2.6, 1.7, FOOT + 0.6, 1.6, FOOT + 0.2);
  /* 右脚 */
  ctx.lineTo(2.2, FOOT);
  ctx.lineTo(0.4, FOOT);
  /* 左半：**完全镜像**（用对称保证"太整齐"） */
  ctx.lineTo(0.4, FOOT);
  ctx.lineTo(-0.4, FOOT);
  ctx.lineTo(-1.6, FOOT + 0.2);
  ctx.bezierCurveTo(-1.7, FOOT + 0.6, -1.9, KNEE - 2.6, -2.0, KNEE);
  ctx.bezierCurveTo(-2.2, KNEE + 1.0, -HIP_HALF + 0.2, HIP - 3.0, -HIP_HALF, HIP);
  ctx.bezierCurveTo(-2.8, HIP + 0.6, -2.9, SHOULDER + 2.6, -3.0, SHOULDER + 1.6);
  ctx.bezierCurveTo(-3.2, SHOULDER + 3.4, -SHOULDER_HALF + 1.0, HIP - 1.0, -SHOULDER_HALF + 0.5, HIP + 2.6);
  ctx.lineTo(-SHOULDER_HALF - 0.1, HIP + 2.4);
  ctx.bezierCurveTo(-SHOULDER_HALF - 0.6, HIP + 1.2, -SHOULDER_HALF - 0.4, SHOULDER + 3.0, -SHOULDER_HALF - 0.2, SHOULDER + 0.8);
  ctx.bezierCurveTo(-SHOULDER_HALF, SHOULDER - 0.5, -3.0, SHOULDER + 0.1, -1.2, SHOULDER + 0.4);
  ctx.lineTo(-1.2, HEAD_BOT - 0.1);
  ctx.bezierCurveTo(-2.2, HEAD_BOT - 0.2, -4.0, HEAD_BOT + 0.4, -4.3, HEAD_BOT + 1.6);
  ctx.bezierCurveTo(-4.5, TOP + 2.4, -3.0, TOP + 0.2, 0, TOP);
  ctx.closePath();

  /*
   * **纯色填充，不描边**。
   *
   * 这是和上一版最大的差别：**没有描边就没有"绘画痕迹"**。
   * 它的边界就是色块的边界，看起来像"一个东西在这儿"，不是"画上去的"。
   */
  ctx.fillStyle = FLAT;
  ctx.fill();

  /*
   * ═══ 一点点内部信息（**不平涂、但也不立体**）═══
   *
   * 完全平会读成"缺画"。这里给两处**同样尺寸、同样形状**的东西：
   *
   *   ① 两个**对称的黑眼睛**（不是洞，是一块深色——它没有"里面"）
   *   ② 一道**对称的深色**（不是嘴，是下巴和脖子之间那块暗）
   *
   * ⚠️ 两样都**左右对称**，而且**不用渐变的边缘**（那样就有立体感了）。
   */
  for (const sx of [-1.9, 1.9] as const) {
    ctx.beginPath();
    ctx.ellipse(sx, -18.1, 0.85, 0.62, 0, 0, Math.PI * 2);
    ctx.fillStyle = FLAT_DARK;
    ctx.fill();
  }
  /* 下巴那道（横的，压在头下缘） */
  ctx.beginPath();
  ctx.ellipse(0, HEAD_BOT + 1.0, 2.3, 0.7, 0, 0, Math.PI * 2);
  ctx.fillStyle = FLAT_DARK;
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
