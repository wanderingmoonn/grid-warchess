/**
 * 黑暗动乱扩展 · 影系三兵。
 *
 * ── 2026-12-13 第二版：**推翻重画**，第一版全错 ────────────────────
 *
 * 第一版我自己编了一套"兽 → 人影 → 人的王"的递进，还画成了四足兽、
 * 人形剪影、戴冠的王。用户原话：
 *
 *   「蚀影不需要画成兽……就是人被暗影侵蚀控制了。
 *     暗影设定上就是一团活着的影子，没有说是人影，不要画成人形。
 *     影主也从来就不是个人，名字拆开来是暗影之主，直接画成一团暗影中间一个眼睛。
 *     这 3 个有设定吗，有设定就按照设定来，现在这个版本跑偏太远了。」
 *
 * **有设定，而且我一开始就搜到了却没照着做**——
 * `dark-turmoil-packs.ts` 里写着：
 *   蚀影：「被暗影吞噬的**尸体爬了起来**」→ 是**标准人形**被侵蚀
 *   暗影：「一团会杀人的影子」            → **没有固定形状**
 *   影主：「第一任暗影之主是尸骸仙帝的影子」→ **不是人，是影的主**
 *
 * ⚠️ **教训**：`docs/ART-AUDIT-*.md` 那张表写着"半透明人形 / 人形+小影"，
 * 和代码注释、用户口径都不符——**文档会错，代码注释和用户的话才是权威**。
 * 那张表已经就地更正。
 *
 * ── 三件的正确关系 ──────────────────────────────────────────────
 *
 *   蚀影 = **人形 + 被暗影盖住**（形在，质地已经不是肉了）
 *   暗影 = **一团活影子**（没有形状，会飘、会伸）
 *   影主 = **一团暗影 + 一只眼**（无形状，但"有中心、有意图"）
 *
 * 三件之间**不是同一副骨架的递进**，而是"影"这个东西的三种存在方式：
 * 附在尸体上 / 自己活着 / 成了主。
 *
 * ── 和骨系的分工 ────────────────────────────────────────────────
 *
 * 骨系 = **亮骨头 + 黑红**（新鲜点化）。
 * 影系 = **纯黑紫 + 暗红眼**，没有一处亮骨头。
 * 两个包在同一张图上，一眼要能分出"这是骨头那个"还是"影子那个"。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';

/* ───────────────────────────── 工具 ───────────────────────────── */

/*
 * ⚠️ 这里**没有 `poly`**，也不 import `cultivation/parts.ts`。
 *
 * 那个文件会把核心 `angled-units.ts` 拖进一个独立的 chunk，
 * 于是 `registerAngledUnitArt` 注册进 A 副本、`paintAngledUnit` 查 B 副本，
 * 扩展兵种全部退化成白卡片、一行报错都没有（2026-12-13 在骨系上踩过）。
 *
 * 影系全是渐变团，用不上多边形，所以干脆不备一份。
 */

/** 一团没有硬边的暗影（径向渐变）。影系所有"体"都用它画。 */
function blob(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number, rx: number, ry: number,
  color: string, alpha: number,
): void {
  const g = ctx.createRadialGradient(cx, cy, 0.4, cx, cy, Math.max(rx, ry));
  const n = parseInt(color.slice(1), 16);
  const r = (n >> 16) & 0xff, gg = (n >> 8) & 0xff, b = n & 0xff;
  g.addColorStop(0, `rgba(${r},${gg},${b},${alpha})`);
  g.addColorStop(0.6, `rgba(${r},${gg},${b},${alpha * 0.6})`);
  g.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
}

/* ───────────────────────────── 蚀影 ───────────────────────────── */

/**
 * 蚀影：**标准人形，被暗影侵蚀盖住**。
 *
 * ── 设定依据 ────────────────────────────────────────────────────
 *
 * `dark-turmoil-packs.ts` 的日志原文：「被暗影吞噬的尸体**爬了起来**——蚀影。」
 * 用户：「就是人被暗影侵蚀控制了。」
 *
 * 所以它**必须是人形**，而且**必须能看出是人**——
 * 这是它和暗影（一团没形状的影）最大的区别。
 *
 * ── 画法：先画人，再盖影 ────────────────────────────────────────
 *
 * ① **完整的人形**（标准人体坐标：脚 0 / 胯 -7.8 / 肩 -14.8 / 头 -17.4）
 * ② 在上面盖一层**半透明暗影**——不是涂黑，是"糊了一层不均匀的影"，
 *    所以要留一些地方透出底下的人（脸的一侧、胸口、一条腿）
 * ③ 脸上**两点暗红眼**（被控制的那双眼睛——这是它还是"生物"的证据）
 * ④ 边缘散（共同语言：不用实线，用几团渐淡的叠层）
 *
 * ⚠️ 关键判断：**"盖住"不等于"涂黑"**。
 * 全涂黑就变成了暗影（没有形状）。必须让人形读得出来，
 * 暗影只是"糊在它身上的一层东西"。
 */
export function paintShadowBeast(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  /* 标准人体坐标（照抄 `drawSkeletonWarrior`，全世界统一） */
  const FOOT = 0, HIP = -7.8, CHEST = -14.8, HEAD = -17.4;

  /*
   * 姿态：**佝偻、前倾**。
   * 它 `move: 2`、慢、近战——「爬了起来」的东西不会站得笔挺。
   * 前倾 8° 就够，再多就读成"要摔倒"。
   */
  ctx.rotate(-0.14);

  const BONE_IN = '#8a7d70';   // 底下透出来的人（灰褐，不是肉色——它已经不是活人了）
  const BONE_DK = '#5e5449';
  const SH = '#1e1828';        // 暗影（盖在上面的那层）
  const SH2 = '#2e2640';

  /* ① 脚下的影（它从地里爬起来的东西，影子要重） */
  ctx.save();
  ctx.globalAlpha *= 0.5;
  blob(ctx, -0.3, 0.5, 7.0, 2.3, '#171020', 0.9);
  ctx.restore();

  /* ② 人形：**简化的躯干 + 四肢**（不画细节，因为一半会被影盖住） */
  /*
   * ⚠️ **腿必须张开，脚要落在地上**（2026-12-13 用户：「看着站立不稳」）。
   *
   * 上一版两条腿几乎是垂直线（胯 ±1.2 → 脚 ±2.0），脚只比胯宽 0.8，
   * 重心全压在中间那一点上——**读起来就是站不稳**。
   *
   * 照标准人的站姿（`drawSwordsmanSoldier`）：**胯 ±1.6 → 脚 ±3.0**，
   * 而且**前后错开**（一条在前、一条在后），这才是"站着"。
   * 再加一块**脚掌**贴地——没有脚掌，腿就是两根戳在地上的棍。
   */
  /* 后腿（左，暗）：往后撤 */
  ctx.beginPath();
  ctx.moveTo(-1.9, HIP); ctx.lineTo(-0.6, HIP);
  ctx.lineTo(-2.6, FOOT - 0.2); ctx.lineTo(-3.9, FOOT - 0.4);
  ctx.closePath();
  ctx.fillStyle = BONE_DK; ctx.fill();
  /* 后脚掌 */
  ctx.beginPath();
  ctx.moveTo(-4.0, FOOT - 0.9); ctx.lineTo(-2.4, FOOT - 0.7);
  ctx.lineTo(-2.3, FOOT + 0.2); ctx.lineTo(-4.2, FOOT + 0.1);
  ctx.closePath();
  ctx.fillStyle = '#4a4238'; ctx.fill();

  /* 前腿（右，亮）：往前迈 */
  ctx.beginPath();
  ctx.moveTo(0.6, HIP); ctx.lineTo(1.9, HIP);
  ctx.lineTo(3.0, FOOT - 0.1); ctx.lineTo(1.7, FOOT - 0.4);
  ctx.closePath();
  ctx.fillStyle = BONE_IN; ctx.fill();
  /* 前脚掌 */
  ctx.beginPath();
  ctx.moveTo(1.5, FOOT - 0.7); ctx.lineTo(3.2, FOOT - 0.5);
  ctx.lineTo(3.3, FOOT + 0.3); ctx.lineTo(1.3, FOOT + 0.2);
  ctx.closePath();
  ctx.fillStyle = '#6a6055'; ctx.fill();

  /* 躯干（前倾后肩前移，所以上沿往 +x 偏） */
  ctx.beginPath();
  ctx.moveTo(-2.4, HIP - 0.6);
  ctx.quadraticCurveTo(-3.2, CHEST + 2.0, -2.2, CHEST - 0.4);
  ctx.quadraticCurveTo(0.2, CHEST - 1.6, 2.6, CHEST + 0.2);
  ctx.quadraticCurveTo(3.0, CHEST + 3.0, 2.2, HIP - 0.6);
  ctx.closePath();
  ctx.fillStyle = BONE_IN; ctx.fill();

  /* 左臂：垂着，末端垂到胯下（被控制的人，手臂是耷拉的） */
  ctx.beginPath();
  ctx.moveTo(-2.4, CHEST + 0.4); ctx.lineTo(-1.6, CHEST + 1.0);
  ctx.lineTo(-1.2, HIP + 0.6); ctx.lineTo(-2.2, HIP + 0.2);
  ctx.closePath();
  ctx.fillStyle = BONE_DK; ctx.fill();

  /* 右臂：**往前伸，手掌撑开**（爬/抓的姿态） */
  ctx.beginPath();
  ctx.moveTo(2.6, CHEST + 0.2); ctx.lineTo(3.4, CHEST + 0.6);
  ctx.quadraticCurveTo(5.2, CHEST + 2.6, 5.4, CHEST + 4.2);
  ctx.lineTo(4.4, CHEST + 4.4);
  ctx.quadraticCurveTo(4.0, CHEST + 2.8, 2.4, CHEST + 1.2);
  ctx.closePath();
  ctx.fillStyle = BONE_IN; ctx.fill();

  /* 头（六边形，和全场所有兵一个轮廓） */
  const hx = 0.4, hy = HEAD;
  ctx.beginPath();
  ctx.moveTo(hx - 1.7, hy - 1.5); ctx.lineTo(hx + 1.5, hy - 1.5);
  ctx.lineTo(hx + 1.8, hy + 0.5); ctx.lineTo(hx + 0.9, hy + 2.0);
  ctx.lineTo(hx - 1.1, hy + 2.0); ctx.lineTo(hx - 1.8, hy + 0.5);
  ctx.closePath();
  ctx.fillStyle = BONE_IN; ctx.fill();

  /*
   * ③ 盖影：**不均匀的几团**，故意漏出底下的人。
   *
   * ⚠️ 这是整个兵种最难的一处。全涂黑 = 暗影（没形状）；
   * 不涂 = 活人。要的是"半个身子已经被影吃掉"。
   * 所以：**左半边盖满，右半边留出一张脸和一条腿**。
   */
  ctx.save();
  ctx.globalAlpha *= 0.92;
  /* 腰到腿：整片盖掉（下半身被吃掉得最彻底） */
  blob(ctx, -0.4, HIP - 1.6, 4.2, 5.0, SH, 0.95);
  /* 胸口一片 */
  blob(ctx, -0.8, CHEST + 2.4, 3.4, 3.6, SH, 0.9);
  /* 头的左半（**右边留出来**，那是它的脸） */
  ctx.save();
  ctx.beginPath();
  ctx.rect(hx - 3.0, hy - 3.0, 3.2, 6.0);
  ctx.clip();
  blob(ctx, hx - 0.6, hy, 2.4, 2.6, SH, 0.95);
  ctx.restore();
  /* 左臂整条盖掉 */
  blob(ctx, -1.8, CHEST + 4.0, 2.0, 3.6, SH, 0.9);
  ctx.restore();

  /* ④ 影的边缘：**往外散**（共同语言，不用实线轮廓） */
  ctx.save();
  ctx.globalAlpha *= 0.5;
  blob(ctx, -4.2, HIP - 2.0, 2.8, 3.0, SH2, 0.7);
  blob(ctx, 3.6, CHEST + 5.0, 2.0, 2.4, SH2, 0.55);
  blob(ctx, 0.8, HIP + 1.0, 3.4, 1.8, SH2, 0.6);
  ctx.restore();

  /* ⑤ 两点暗红眼（被控制的人还剩这一点"是活的"） */
  for (const ex of [hx - 0.75, hx + 0.55]) {
    blob(ctx, ex, hy + 0.1, 0.95, 0.8, '#0a0610', 0.9);
    ctx.fillStyle = '#a8281c';
    ctx.fillRect(ex - 0.34, hy - 0.05, 0.68, 0.4);
    ctx.fillStyle = '#e05a3c';
    ctx.fillRect(ex - 0.12, hy + 0.0, 0.24, 0.24);
  }

  /* ⑥ 身上几缕往上飘的影（它还在被侵蚀，边缘在冒） */
  ctx.save();
  ctx.globalAlpha *= 0.55;
  for (const [x0, y0, x1, y1, w] of [
    [-2.6, CHEST + 1.0, -4.6, CHEST - 2.0, 0.9],
    [2.4, HIP - 1.0, 4.4, HIP - 4.0, 0.75],
  ] as const) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(46,38,64,0.9)');
    g.addColorStop(1, 'rgba(46,38,64,0)');
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) / 2 + 0.5, (y0 + y1) / 2 - 1.0, x1, y1);
    ctx.strokeStyle = g;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore();
}

/* ───────────────────────────── 暗影 ───────────────────────────── */

/**
 * 暗影：**一团活着的影子**。
 *
 * ── 设定 ────────────────────────────────────────────────────────
 *
 * `dark-turmoil-packs.ts`：「暗影（一团会杀人的影子）」。
 * 用户：「暗影设定上就是一团活着的影子，没有说是人影，不要画成人形。」
 *
 * 所以它**没有形状**——不是人的形状，也不是任何形状。
 * 上一版我画成人形剪影，是把"影子"当成了"人的影子"，错在这里。
 *
 * ── 怎么画"活着的、没有形状的一团" ──────────────────────────────
 *
 * 难点：**"没有形状"和"读不出是什么"之间只有一线**。
 * 上一版画成三层同心椭圆 → 读成黑蘑菇；画成人形 → 读成黑影人。
 * 两个都不对。
 *
 * 答案是**不对称的、有方向的、有触须的一团**：
 *
 *   ① 主体：**下宽上尖的锥形**（不是椭圆）——重心在下面，
 *      像一摊正在往上长起来的东西。椭圆是"物体"，锥形是"在长"。
 *   ② **三个不同方向的"伸"**（不是对称的角）：左下伸出去一条、
 *      右上伸一条、顶上散开一片。**不数、不等长、不对称**
 *      ——一旦对称就变成"长角的生物"。
 *   ③ 边缘全部是渐变的（共同语言：不用实线）
 *   ④ 两点暗红眼，**但位置要偏**（不在正中），因为这东西没有脸
 *
 * ⚠️ 和蚀影的区别：蚀影是**人形**被影盖住（形在），
 * 暗影**根本没有形**（只有一团在动的影）。
 * 一格大小下判据：**能不能看出肩膀**。有肩膀 = 蚀影，没有 = 暗影。
 */
export function paintShade(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  /* 空中，比核心抬的 10 再飘一点（它是"活着的"，不该悬得那么稳） */
  const LIFT = 2.4;
  const B = '#221a2e';        // 主体
  const B2 = '#332a44';       // 稍微亮一点的地方（有厚度感）
  const DARK = '#140e1e';     // 最深处

  /* ① 托底：脚下一小片（它飘着，但影子投在地上） */
  ctx.save();
  ctx.globalAlpha *= 0.45;
  blob(ctx, 0.2, 0.4, 5.8, 2.2, '#171020', 0.9);
  ctx.restore();

  ctx.translate(0, -LIFT);

  /*
   * ② 主体：**锥形**（下宽上收）。
   *
   * 用一串从下往上逐渐变小的圆叠出来，而不是一个多边形——
   * 多边形有明确的边，叠圆没有。**没有明确的边 = 没有形状。**
   */
  const body: ReadonlyArray<readonly [number, number, number, number, number]> = [
    // [cx, cy, rx, ry, alpha]
    [0.0, -2.2, 5.0, 3.2, 0.75],
    [-0.4, -5.0, 4.4, 3.4, 0.85],
    [-0.2, -7.8, 3.7, 3.2, 0.9],
    [0.2, -10.4, 3.0, 2.9, 0.88],
    [0.4, -12.8, 2.3, 2.4, 0.8],
  ];
  for (const [cx, cy, rx, ry, a] of body) {
    blob(ctx, cx, cy, rx, ry, B, a);
  }
  /* 内部深处：偏左下，让这一团不是均匀的 */
  blob(ctx, -0.9, -6.6, 2.8, 4.2, DARK, 0.8);

  /*
   * ③ 边缘的"伸"：**必须是散的团，不能是条**。
   *
   * ⚠️ 上一版用 `reach()` 沿一条线摆三团，画出来是**一根斜的粗条**
   * （用户：「感觉有个长条状的东西斜在后面，我不知道这是什么」）。
   * 原因是三团**沿同一方向线性排列**——只要排成一条线，眼睛就读成"一根东西"。
   *
   * 现在改成**不共线的散团**：位置互相错开、大小不等、没有一个方向占主导。
   * 影子往外化的时候不会"伸出一条"，只会"这一块那一块地变淡"。
   */
  for (const [cx, cy, rx, ry] of [
    [-4.4, -3.4, 2.4, 2.0],
    [-3.8, -7.2, 2.0, 2.6],
    [4.2, -6.4, 2.2, 2.0],
    [5.0, -10.0, 1.7, 1.9],
  ] as const) {
    ctx.save();
    ctx.globalAlpha *= 0.5;
    blob(ctx, cx, cy, rx, ry, B2, 0.6);
    ctx.restore();
  }
  /* 顶上：散开的一片（不是尖，是"往上散"） */
  ctx.save();
  ctx.globalAlpha *= 0.55;
  for (const [cx, cy, rx, ry] of [
    [-1.4, -15.0, 1.9, 1.7],
    [1.6, -15.8, 1.6, 1.5],
    [0.0, -17.4, 1.3, 1.7],
  ] as const) {
    blob(ctx, cx, cy, rx, ry, B2, 0.5);
  }
  ctx.restore();

  /* ④ 边缘散（共同语言）：几团很淡的，贴在轮廓外，让边界不闭合 */
  ctx.save();
  ctx.globalAlpha *= 0.4;
  blob(ctx, -5.0, -6.0, 2.4, 2.8, B2, 0.6);
  blob(ctx, 4.6, -5.0, 2.2, 2.6, B2, 0.55);
  blob(ctx, 1.6, -13.2, 2.4, 2.2, B2, 0.5);
  ctx.restore();

  /*
   * ⑤ 两点暗红眼：**位置偏左、间距大**。
   *
   * 正中的两眼读成"一张脸"——它没有脸。
   * 偏一点、分得开一点，才是"这团东西里有两点在看你"。
   */
  for (const [ex, ey] of [[-1.6, -9.4], [1.5, -10.6]] as const) {
    blob(ctx, ex, ey, 1.4, 1.1, '#08050e', 0.92);
    ctx.fillStyle = '#a8281c';
    ctx.globalAlpha *= 0.9;
    ctx.fillRect(ex - 0.5, ey - 0.2, 1.0, 0.42);
    ctx.fillStyle = '#e05a3c';
    ctx.fillRect(ex - 0.18, ey - 0.14, 0.36, 0.3);
    ctx.globalAlpha /= 0.9;
  }

  ctx.restore();
}

/* ───────────────────────────── 影主 ───────────────────────────── */

/**
 * 影主：**一团暗影，中间一只眼睛**。
 *
 * ── 设定 ────────────────────────────────────────────────────────
 *
 * `dark-turmoil-packs.ts`：「影主（**第一任暗影之主是尸骸仙帝的影子**）」。
 * 用户：「影主也从来就不是个人，名字拆开来是**暗影之主**，
 *        直接画成**一团暗影中间一个眼睛**。」
 *
 * 上一版我画成"戴冠的人形"。两个错：
 *   ① 它**不是人**（名字是"影之主"，不是"影人主"）；
 *   ② 冠是我自己加的——设定里没有任何"王权"的说法。
 *
 * ── 怎么画"影的主"（和暗影、蚀影都不同）─────────────────────────
 *
 *   蚀影 = 人形 + 影（有形状，形状是人）
 *   暗影 = 一团影（无形状，也没有中心）
 *   影主 = 一团影 + **一只眼**（无形状，但**有中心、有意图**）
 *
 * 所以影主和暗影的差别**不在大小，在"有没有一只眼"**：
 *
 *   ① 体量更大、更浓（220 血）
 *   ② **中间一只竖眼**——不是两只。两只就是脸，一只才是"这团东西在看你"。
 *      竖着、细长、瞳孔是裂的（像爬虫/深渊），这是全图唯一的焦点。
 *   ③ 眼睛外面**一圈很淡的光晕**（它不只是眼睛，是这一团的核心）
 *   ④ 周围**三四个更小的影**（它会生暗影——设定里 `shadow-spawn`）
 *
 * 加"小影"不是为了好看：影主的机制就是**分裂出暗影**，
 * 画面上带几个小的，玩家一眼就知道"这家伙会生"。
 */
export function paintShadowLord(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  /* 比暗影抬得低：它是"主"，压得住 */
  const LIFT = 1.2;
  const B = '#1a1324';        // 主体（比暗影更深、更浓）
  const B2 = '#2c2338';
  const DARK = '#0d0914';

  /* ① 托底：最大的一片（它的影子最大） */
  ctx.save();
  ctx.globalAlpha *= 0.5;
  blob(ctx, 0.3, 0.5, 7.4, 2.8, '#140d1c', 0.92);
  ctx.restore();

  ctx.translate(0, -LIFT);

  /*
   * ② 主体：**比暗影更大、更"团"**。
   *
   * 暗影是锥形（下宽上尖，像在往上长）；影主是**中间最浓、四周化开**的一团
   * （像一团悬着的、饱和的影）。形状语言不同，才分得开。
   */
  const body: ReadonlyArray<readonly [number, number, number, number, number]> = [
    // [cx, cy, rx, ry, alpha]
    [0.0, -10.0, 8.0, 8.6, 0.72],       // 外圈一大团
    [-0.4, -9.6, 6.4, 7.0, 0.85],
    [-0.6, -9.4, 4.8, 5.4, 0.92],       // 核心最浓
    [0.6, -8.0, 3.6, 4.0, 0.8],
  ];
  for (const [cx, cy, rx, ry, a] of body) {
    blob(ctx, cx, cy, rx, ry, B, a);
  }
  /* 中心最深处（眼睛就长在这里） */
  blob(ctx, -0.2, -10.0, 3.4, 3.6, DARK, 0.85);

  /*
   * ③ 四周：**不对称的几伸**（和暗影同一个语言，但更粗、更缓）
   *
   * 影主不"伸得急"——它是主，是**缓慢地铺开**。
   */
  ctx.save();
  ctx.globalAlpha *= 0.6;
  for (const [cx, cy, rx, ry] of [
    [-5.6, -6.0, 3.0, 3.4],
    [5.4, -8.0, 2.8, 3.2],
    [-3.0, -16.4, 2.6, 2.6],
    [3.2, -16.0, 2.4, 2.4],
    [0.4, -3.0, 4.0, 2.2],
  ] as const) {
    blob(ctx, cx, cy, rx, ry, B2, 0.55);
  }
  ctx.restore();

  /*
   * ④ **中间一只竖眼**——全图唯一的焦点，而且**会动**。
   *
   * 竖长、细、瞳孔是裂的。**一只**是关键：
   * 两只眼 = 一张脸 = 变成人；一只眼 = "这团东西在看你"。
   *
   * ── 动画（2026-12-13 用户）────────────────────────────────────
   *
   * 「作为一系列怪物的顶点，或许要给它一些动画效果来突出重要性，
   *   比如让这个红色瞳孔会动。」
   *
   * ⚠️ **不做"闪烁"**。闪是"要爆了/在充电"，不是"有存在感"。
   * 这里做三件**慢**的事，合起来读成"它在看"：
   *
   *   ① **瞳孔横向平移**（±0.28，周期 6.4 秒）—— 扫视
   *   ② **瞳孔缩放**（0.86~1.10，周期 4.1 秒，和扫视不同频）——
   *      两个不同周期叠加，看起来就"不机械"（同频会读成心跳/呼吸）
   *   ③ **外圈光晕呼吸**（0.72~1.0，周期 3.2 秒）
   *
   * 三个周期都取质数关系（6.4 / 4.1 / 3.2），所以它们**很久才重合同一次**，
   * 玩家看半分钟也不会察觉"这是循环"。
   */
  const t = opts.time ?? 0;
  const pupilDX = Math.sin(t * (Math.PI * 2) / 6.4) * 0.42;
  const pupilScale = 1 + Math.sin(t * (Math.PI * 2) / 4.1) * 0.18;
  const haloPulse = 0.86 + Math.sin(t * (Math.PI * 2) / 3.2) * 0.14;
  const EY = -10.0, EX = -0.2;
  /* 眼窝：先压黑一块，让眼睛从影里"陷进去" */
  blob(ctx, EX, EY, 3.2, 2.8, '#05030a', 0.95);
  /* 眼眶的外光：一圈很淡的暗红（眼睛在"透光"） */
  {
    const R = 2.6 * haloPulse;
    const g = ctx.createRadialGradient(EX, EY, 0.6, EX, EY, R);
    g.addColorStop(0, `rgba(210,70,60,${(0.62 * haloPulse).toFixed(3)})`);
    g.addColorStop(0.55, `rgba(150,34,30,${(0.26 * haloPulse).toFixed(3)})`);
    g.addColorStop(1, 'rgba(120,20,26,0)');
    ctx.beginPath();
    ctx.ellipse(EX, EY, R, R, 0, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }
  /* 眼球（不是白，是暗红——它没有"眼白"这种东西） */
  ctx.beginPath();
  ctx.ellipse(EX, EY, 1.55, 2.15, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#c22a1c';
  ctx.fill();
  /* 眼球边缘一圈更暗的红：读"这是个球体"，不是一块红贴片 */
  ctx.beginPath();
  ctx.ellipse(EX, EY, 1.55, 2.15, 0, 0, Math.PI * 2);
  ctx.strokeStyle = '#6e1010';
  ctx.lineWidth = 0.5;
  ctx.stroke();
  /*
   * 瞳孔：**一道竖裂**（像爬虫）。
   *
   * ⚠️ 上一版裂只有 0.45 宽，缩到一格大小就成了"一个红点"，
   * 完全看不出是竖瞳。现在加宽到 0.62、加长到 ±1.85，
   * 而且**两边各加一道更黑的**，让"裂"这个形状在缩小时也剩得下。
   */
  /*
   * 瞳孔：**位置和大小都跟着时间走**（扫视 + 聚焦）。
   * 用 `translate + scale` 而不是重算路径——路径要按 6 个控制点逐个乘，容易算错。
   */
  const tx = EX + pupilDX;
  ctx.save();
  ctx.translate(tx, EY);
  ctx.scale(pupilScale, 1);
  ctx.beginPath();
  ctx.moveTo(0, -1.85);
  ctx.quadraticCurveTo(0.62, -0.4, 0.46, 0.6);
  ctx.quadraticCurveTo(0.3, 1.5, 0, 1.85);
  ctx.quadraticCurveTo(-0.3, 1.5, -0.46, 0.6);
  ctx.quadraticCurveTo(-0.62, -0.4, 0, -1.85);
  ctx.closePath();
  ctx.fillStyle = '#08040a';
  ctx.fill();
  /*
   * 瞳孔边上一圈更亮的红：瞳孔缩小的时候能看到眼球被"挤亮"，
   * 这一圈是把"缩放"读成"肌肉在动"的关键（没有它，只是变了尺寸）。
   */
  ctx.strokeStyle = `rgba(255,120,96,${(0.30 + (pupilScale - 1) * 2.2).toFixed(3)})`;
  ctx.lineWidth = 0.3;
  ctx.stroke();
  ctx.restore();
  /* 瞳孔里一道极细的亮（唯一的"活"） */
  ctx.beginPath();
  ctx.moveTo(tx, EY - 1.1 * pupilScale);
  ctx.lineTo(tx, EY + 1.0 * pupilScale);
  ctx.strokeStyle = '#ff8a6a';
  ctx.lineWidth = 0.28;
  ctx.stroke();

  /*
   * ⑤ 周围三四个**小影**（`shadow-spawn`：它会分裂出暗影）
   *
   * 位置在身体外侧、不同高度、大小不等——**不要排成环**
   * （排成环读成"光环/召唤阵"）。它们就是三四个小崽子跟着它。
   */
  for (const [cx, cy, rx, ry, a] of [
    [-7.2, -3.0, 2.2, 2.6, 0.75],
    [6.0, -6.2, 1.8, 2.2, 0.7],
    [-4.6, -15.4, 1.4, 1.8, 0.55],
    [4.4, -14.2, 1.3, 1.6, 0.5],
  ] as const) {
    blob(ctx, cx, cy, rx, ry, B, a);
    blob(ctx, cx - 0.2, cy - 0.3, rx * 0.5, ry * 0.5, DARK, a * 0.8);
    /* 每个小影也有一点红眼（它们和影主是同一套） */
    ctx.fillStyle = 'rgba(168,40,28,0.9)';
    ctx.fillRect(cx - 0.5, cy - 0.2, 0.42, 0.3);
    ctx.fillRect(cx + 0.14, cy - 0.24, 0.34, 0.26);
  }

  /* ⑥ 边缘散（共同语言） */
  ctx.save();
  ctx.globalAlpha *= 0.35;
  blob(ctx, -7.8, -9.0, 2.6, 3.0, B2, 0.5);
  blob(ctx, 7.4, -11.0, 2.4, 2.8, B2, 0.45);
  ctx.restore();

  ctx.restore();
}
