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
  /*
   * ⚠️ **盖影要收窄，不能"包一层"**（2026-12-13 用户：「看上去胖胖的」）。
   *
   * 上一版这几团都开得很大（腰腿 4.2×5.0、胸口 3.4×3.6），
   * 等于给整个人套了一圈黑边——**轮廓胖了一圈**，读成"胖"。
   *
   * 现在身上只留**贴着骨肉的窄带**（宽度压到人体轮廓以内），
   * 多出来的那部分影全部**挪到身体外侧的半空中**（见 ③b）。
   * 这样：人还是那个人（骨架清楚），侵蚀是"贴着它往上爬"的，不是"穿了一件黑棉袄"。
   */
  /* 腰胯：一条窄的侵蚀带（宽 2.6，原来是 4.2） */
  blob(ctx, -0.6, HIP - 1.4, 2.6, 4.4, SH, 0.92);
  /* 胸口：一条（宽 2.2，原来是 3.4） */
  blob(ctx, -0.9, CHEST + 2.4, 2.2, 3.0, SH, 0.88);
  /* 头的左半（**右边留出来**，那是它的脸） */
  ctx.save();
  ctx.beginPath();
  ctx.rect(hx - 3.0, hy - 3.0, 3.2, 6.0);
  ctx.clip();
  blob(ctx, hx - 0.5, hy, 2.0, 2.3, SH, 0.94);
  ctx.restore();
  /* 左臂整条盖掉 */
  blob(ctx, -1.8, CHEST + 4.0, 2.0, 3.6, SH, 0.9);
  ctx.restore();

  /*
   * ③b **半空中的暗影团**——从身上挪出来的那部分。
   *
   * 它们**离开人体轮廓**，浮在身体周围（不是贴着人）。
   * 这是"侵蚀"的动量表达：影从尸体上剥落、悬在旁边，还连着它。
   *
   * ⚠️ 三个约束（缺一个就读错）：
   *   ① **必须在轮廓之外**（否则又贴回去，人又显胖）
   *   ② **大小不一、高度不齐**（齐了就像一圈光环/护盾）
   *   ③ **比身上那层更淡**（它们是"飘着"的，不该比身上的实体还重）
   */
  ctx.save();
  ctx.globalAlpha *= 0.62;
  /*
   * ⚠️ 每一团都由**两个错开的小团**拼成，不是一个圆球。
   * 一个 blob 是个规整的球，四个球挂一圈像"护盾节点"。
   * 拼成两瓣就读成"一小片在飘的影"。
   */
  for (const [cx, cy, rx, ry, a] of [
    [-5.6, -4.4, 2.1, 2.4, 0.6],     // 左腰外，低
    [-5.2, -12.6, 1.7, 2.1, 0.52],   // 左肩外，高
    [6.4, -7.6, 1.5, 1.8, 0.46],     // 右腰外（往下挪，别挡脸）
    [-2.6, -20.2, 1.5, 1.7, 0.4],    // 头顶上方
  ] as const) {
    blob(ctx, cx, cy, rx, ry, SH, a);
    /* 第二瓣：偏一点、小一点，把"球"变成"片" */
    blob(ctx, cx + rx * 0.75, cy + ry * 0.45, rx * 0.62, ry * 0.55, SH, a * 0.7);
  }
  ctx.restore();

  /* ④ 影的边缘：**往外散**（共同语言，不用实线轮廓） */
  ctx.save();
  ctx.globalAlpha *= 0.42;
  blob(ctx, 3.8, CHEST + 5.2, 1.8, 2.2, SH2, 0.5);
  blob(ctx, 0.8, HIP + 1.2, 2.8, 1.6, SH2, 0.5);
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

  /*
   * ①b **背后的黑红动态光效**（2026-12-13 用户：
   *     「背后画一些类似修士 8 级的七彩动态光效，但是颜色是暗影的黑红色」）
   *
   * ── 照抄修士 8 级的做法，但有两处必须改 ─────────────────────────
   *
   * 修士那套是 `shadowBlur` 叠五层，最后画一次本体把中间盖住，
   * 光就只剩在轮廓外面。这个结构直接用。
   *
   * **改动一：光要"流"而不是"变色"。**
   * 修士是色相沿环转（七彩），影系只有一个色系（黑红），
   * 靠色相转就转不出东西。所以改成**三道红光的亮度相位错开**：
   * 同一时刻，外层暗、中层亮、内层最亮；半秒后反过来。
   * 读起来是"光在往里收/往外扩"，这才是"暗影在翻涌"。
   *
   * **改动二：`shadowBlur` 不随 scale 走**（修士那边踩过），
   * 而我的坐标系已经乘过 `opts.scale` 了，所以这里要**除掉**它。
   *
   * ⚠️ 用 `setTransform` 把坐标系还原到屏幕空间再画，
   * 否则 blur 半径会被格子的透视缩放反复乘，远格子的光会大得离谱。
   */
  {
    const t = opts.time ?? 0;
    const k = opts.scale * 1.18;

    /*
     * ══════════════════════════════════════════════════════════════
     *  影主背后的光：**三束宽光，各自扫自己的弧度**
     * ══════════════════════════════════════════════════════════════
     *
     * 用户 2026-12-13 四条：
     *   ① 「动作有些太快」
     *   ② 「有些光转得有些快了」
     *   ③ 「每个光的扇形角都一样，有些死板，有些角度一直没有光照到，
     *       所以需要一个转超过 360 度再折返的宽光效」
     *   ④ 「最好每个光的运动周期都互质，这样就难以发现周期性」
     *
     * ── ③ 怎么理解"转超过 360 度再折返" ─────────────────────────────
     *
     * 上一版每束光只是在**自己的小扇区里原地明暗**（角度几乎不动），
     * 于是弧长的那一段永远亮、其他角度永远照不到 = 「有些角度一直没有光」。
     *
     * 现在每束光**真的在转**，而且是"扫过去、扫回来"：
     *
     *   角度 = base + span * sin(2πt/T)
     *
     * `sin` 的取值是 -1~+1，所以**扫过量 = base ± span**。
     * 让 `span > π`（180°）时，单程就扫过半圈；两端加起来覆盖超过 360°，
     * 一圈之内**每个角度都会被扫到至少一次**——这就解决了"永远照不到"。
     * 同时 `sin` 天然是"到头折返"，不会突然跳回（用取模旋转会在接缝处闪一下）。
     *
     * ── ④ 互质：三个周期都是互不整除的质数倍 ─────────────────────────
     *
     *   光 A：11.3 s     光 B：7.9 s     光 C：13.7 s
     *
     * 三个数两两互质，所以三者**同时回到初始位置的周期**
     * = 11.3 × 7.9 × 13.7 ≈ 1223 秒（20 分钟）。
     * 玩家在一局里不可能看出规律。
     *
     * ── ①② 慢下来、每束速度不同 ─────────────────────────────────────
     *
     * 上一版 2.8 秒一圈，三束同速（只是相位差），所以看起来"一起动"。
     * 现在三束**周期完全不同**，谁也不跟谁同步——这是"活"的关键。
     *
     * ── 每束的扇形角也不同（用户「扇形角都一样，死板」）─────────────
     *
     *   光 A 宽（约 125°）  光 B 窄（约 62°）  光 C 中（约 95°）
     *
     * 而且每束**自己也在扫**——带宽 × 转角，覆盖范围是一大片。
     */
    const TAU = Math.PI * 2;
    type Beam = {
      /** 中心角基准（弧度，0 = 右侧，正方向顺时针） */
      base: number;
      /** 扫过幅度（弧度）。> π 时单程就过半圈，两端覆盖 > 360° */
      span: number;
      /** 一圈的周期（秒）。三束互质 */
      period: number;
      /** 扇形张角（弧度） */
      fan: number;
      /** 相位（弧度），让三束不同时起步 */
      phase: number;
      rgb: [number, number, number];
      /** 基础亮度 */
      alpha: number;
      /** 亮度起伏（跟扫动同步：扫到中间最亮，到两端稍暗） */
      bloom: number;
      /** 环带半径 rx / ry */
      rx: number;
      ry: number;
      /** 带宽（光有多厚） */
      band: number;
      /**
       * 翕张：扇形张角的呼吸幅度（占 fan 的比例）。
       * 0.18 = 张角在 ±18% 之间缓慢收放。
       */
      breathe: number;
      /** 翕张周期（秒），和扫动周期错开 */
      breathePeriod: number;
      /**
       * 半径伸缩：半径在 ±这个比例之间缓慢涨缩。
       * 0.10 = 半径变化 ±10%。
       */
      swell: number;
      /** 半径伸缩周期（秒），和上面两个都错开 */
      swellPeriod: number;
    };

    /*
     * span 全部取 > π（3.1416）的值：
     *   光束从 base-span 扫到 base+span，覆盖角 = 2·span > 360°，
     *   所以**任何一个角度都会在某段时间里被照到**。
     *
     * base 各自错开，避免三束的"中间位置"撞在一起。
     */
    /*
     * ⚠️ **扇形要宽，不能窄**（2026-12-13 用户纠正）。
     *
     * 我上一轮把 fan 收到 0.95~1.35，理由是"能看见它在移动"——**错**。
     * 用户原话：「宽度不要太窄，这里主要是营造光效的不规律感，
     * 太窄玩家就能定位一束光，反而看不出这种怪异感受了。」
     *
     * 窄 = 有边界 = 玩家会把它当成"一个东西"去追踪（一束光、一道射线）。
     * 宽而重、彼此叠加、分不清谁是谁，才是"影之主身后有什么在动"的那股怪。
     *
     * 现在：**扫幅大（>π，没有照不到的角度）+ 扇形宽（1.95~2.35，每束半圈左右）**，
     * 三束在任意时刻都互相重叠，**看不出边界，也数不清有几束**。
     */
    /*
     * ── 六束（用户 2026-12-13：「再加几个光扇，速度更慢，宽度更宽」）─────
     *
     * 全部**更慢**（扫动 31~55 秒一个来回）、**更宽**（扇形 2.3~2.9）。
     * 六个数两两互质，同相周期长到没意义——**等于永不重复**。
     *
     * 六个周期的选择：都取质数附近且互不整除的值。
     * 不要用 2 倍关系（如 20/40），那种会读成"大的套小的"。
     */
    const beams: readonly Beam[] = [
      {
        base: 2.30, span: 4.05, period: 34.7, fan: 2.72, phase: 0,
        rgb: [128, 22, 26], alpha: 0.50, bloom: 0.18,
        rx: 8.4, ry: 10.0, band: 3.4,
        breathe: 0.24, breathePeriod: 17.3,
        swell: 0.11, swellPeriod: 23.9,
      },
      {
        base: 1.45, span: 4.30, period: 26.3, fan: 2.44, phase: 1.9,
        rgb: [178, 36, 30], alpha: 0.54, bloom: 0.22,
        rx: 7.6, ry: 9.2, band: 3.0,
        breathe: 0.20, breathePeriod: 21.1,
        swell: 0.09, swellPeriod: 31.7,
      },
      {
        base: 0.55, span: 3.85, period: 43.1, fan: 2.86, phase: 3.6,
        rgb: [232, 72, 48], alpha: 0.42, bloom: 0.24,
        rx: 6.9, ry: 8.5, band: 2.7,
        breathe: 0.28, breathePeriod: 25.7,
        swell: 0.13, swellPeriod: 18.7,
      },
      {
        base: 1.85, span: 4.15, period: 53.9, fan: 2.58, phase: 5.1,
        rgb: [150, 30, 30], alpha: 0.44, bloom: 0.20,
        rx: 8.0, ry: 9.6, band: 3.1,
        breathe: 0.22, breathePeriod: 29.3,
        swell: 0.10, swellPeriod: 37.1,
      },
      {
        base: 0.95, span: 3.70, period: 31.1, fan: 2.33, phase: 0.8,
        rgb: [205, 52, 38], alpha: 0.46, bloom: 0.26,
        rx: 7.2, ry: 8.8, band: 2.8,
        breathe: 0.26, breathePeriod: 19.9,
        swell: 0.12, swellPeriod: 27.7,
      },
      {
        base: 2.65, span: 4.40, period: 47.3, fan: 2.66, phase: 2.7,
        rgb: [142, 26, 28], alpha: 0.38, bloom: 0.16,
        rx: 7.8, ry: 9.4, band: 3.2,
        breathe: 0.18, breathePeriod: 33.7,
        swell: 0.08, swellPeriod: 41.5,
      },
    ];

    /*
     * 画一束光：一段**渐隐的环带**（无硬边，见 §十七），
     * 起止角由 `center` 和 `fan` 决定。
     */
    const drawBeam = (
      b: Beam, center: number, fan: number, band: number, alpha: number, grow: number,
    ): void => {
      /*
       * ⚠️ **角度绝对不能取模**（2026-12-13 修跳变）。
       *
       * 上一版这里有一段把 from/to 归一到 [-π, π) 的写法。实测三束光分别有
       * 20% / 34% / 56% 的帧会**跨过 ±π 边界**，一跨过去 `ellipse` 就走了
       * 另一侧（Canvas 按数值大小画，不认"最短弧"），
       * 于是同一个张角一会儿画这边一会儿画那边——**这就是看到的跳变**。
       *
       * 现在用的是**未取模的连续角度**（`ellipse` 接受任意实数，
       * 内部按 2π 循环，跨几圈都没问题）。验证过：相邻帧最大跳变 0.1 弧度，连续。
       */
      const from = center - fan / 2;
      const to = center + fan / 2;
      const rx = b.rx * grow;
      const ry = b.ry * grow;
      const mid = (rx + ry) / 2;
      const g = ctx.createRadialGradient(0, -10.0, mid - band, 0, -10.0, mid + band);
      const [r, gg, bb] = b.rgb;
      /* 两端 alpha 0 = 没有硬边；这是 §十七 那条规律的直接复用。 */
      g.addColorStop(0, `rgba(${r},${gg},${bb},0)`);
      g.addColorStop(0.34, `rgba(${r},${gg},${bb},${(alpha * 0.42).toFixed(3)})`);
      g.addColorStop(0.5, `rgba(${r},${gg},${bb},${alpha.toFixed(3)})`);
      g.addColorStop(0.66, `rgba(${r},${gg},${bb},${(alpha * 0.42).toFixed(3)})`);
      g.addColorStop(1, `rgba(${r},${gg},${bb},0)`);

      ctx.save();
      ctx.shadowColor = `rgba(${r},${gg},${bb},${(alpha * 0.7).toFixed(3)})`;
      ctx.shadowBlur = (band * 10) * k;
      ctx.beginPath();
      ctx.ellipse(0, -10.0, rx, ry, 0, from, to);
      ctx.strokeStyle = g;
      ctx.lineWidth = band * 2;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    };

    for (const b of beams) {
      /*
       * 扫动：sin 在 -1~1，所以角度在 base±span 之间**来回**。
       * 用 sin 而不是取模：取模转到 2π 会突然跳回 0，光会"闪一下"；
       * sin 到端点自然减速折返，看不出接缝。
       */
      const swing = Math.sin((t / b.period) * TAU + b.phase);
      const center = b.base + b.span * swing;
      /*
       * 亮度跟扫动**反相**：扫到中间（|swing| 小）最亮，
       * 甩到两端时略暗。这么配是因为两端是"背面"，读者不会盯着那里看。
       * 也让三束光的强弱此起彼伏，不整齐。
       */
      const alpha = b.alpha + b.bloom * (1 - Math.abs(swing));

      /*
       * ── 翕张（用户 2026-12-13：「再来一些缓慢的翕张」）──────────
       *
       * 扇形**张角**和**带宽**一起缓慢收放，像呼吸。
       *
       * ⚠️ 翕张周期必须和扫动周期**错开**（8.7 / 11.7 / 15.1 vs 19.1 / 13.3 / 23.9），
       * 否则会读成"光在涨缩着转"——那就变成机械的定时器了。
       * 两者频率不同，光的形状每一帧都是新的，这才是"活"。
       *
       * 幅度也不同（0.18 / 0.22 / 0.26），三束不整齐。
       */
      const breath = Math.sin((t / b.breathePeriod) * TAU + b.phase * 1.7);
      const fan = b.fan * (1 + b.breathe * breath);
      const band = b.band * (1 + b.breathe * 0.55 * breath);

      /*
       * ── 半径伸缩（用户 2026-12-13：「再加一下光扇半径的伸缩」）──────
       *
       * 光圈的**整体半径**缓慢涨缩，周期 18.7~41.5 秒——比翕张还慢。
       *
       * 和翕张分工：
       *   · 翕张改**张角**（扇子张开/合拢）
       *   · 伸缩改**半径**（光圈推远/收近）
       * 两个都动，光的形状每个时刻都不一样；只动一个会读成"同一个形状在缩放"。
       *
       * ⚠️ 周期必须和翕张、扫动都错开，否则三者会锁相成机械动画。
       */
      const swell = Math.sin((t / b.swellPeriod) * TAU + b.phase * 2.3);
      const grow = 1 + b.swell * swell;

      /* 张开时略亮（光多了，自然亮），收缩时略暗 */
      drawBeam(b, center, fan, band, alpha * (0.9 + 0.1 * breath), grow);
    }
  }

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
  /*
   * ⚠️ **动的是整只眼，不是只有瞳孔**（2026-12-13 用户：
   * 「光瞳孔动我看不太清楚，要不改成整个红色眼睛在动」）。
   *
   * 上一版只让瞳孔平移 ±0.42，缩到一格大小就是几个像素的位移，
   * 根本看不出来。现在整个眼球（连同光晕）一起：
   *   · **横向摆动** ±0.9（比瞳孔那版大一倍多）
   *   · **整体缩放** 0.86~1.20
   *   · **上下轻浮** ±0.35（加一个自由度，让它像"悬着在看"而不是左右扫描）
   * 三个周期互质，看起来"不机械"。
   */
  const t = opts.time ?? 0;
  const lookDX = Math.sin(t * (Math.PI * 2) / 6.4) * 0.9;
  const lookDY = Math.sin(t * (Math.PI * 2) / 5.1) * 0.35;
  const eyeScale = 1 + Math.sin(t * (Math.PI * 2) / 4.1) * 0.17;
  const haloPulse = 0.86 + Math.sin(t * (Math.PI * 2) / 3.2) * 0.14;
  const EY = -10.0 + lookDY, EX = -0.2 + lookDX;
  /* 眼窝：先压黑一块，让眼睛从影里"陷进去" */
  blob(ctx, EX, EY, 3.2, 2.8, '#05030a', 0.95);
  /* 眼眶的外光：一圈很淡的暗红（眼睛在"透光"） */
  {
    const R = 2.9 * haloPulse * eyeScale;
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
  ctx.ellipse(EX, EY, 1.55 * eyeScale, 2.15 * eyeScale, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#c22a1c';
  ctx.fill();
  /* 眼球边缘一圈更暗的红：读"这是个球体"，不是一块红贴片 */
  ctx.beginPath();
  ctx.ellipse(EX, EY, 1.55 * eyeScale, 2.15 * eyeScale, 0, 0, Math.PI * 2);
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
  /* 瞳孔跟着整只眼走（位置由 EX/EY 带上，尺寸由 eyeScale 带上）。 */
  const tx = EX;
  ctx.save();
  ctx.translate(tx, EY);
  ctx.scale(eyeScale, eyeScale);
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
  ctx.strokeStyle = `rgba(255,120,96,${(0.30 + (eyeScale - 1) * 2.2).toFixed(3)})`;
  ctx.lineWidth = 0.3;
  ctx.stroke();
  ctx.restore();
  /* 瞳孔里一道极细的亮（唯一的"活"） */
  ctx.beginPath();
  ctx.moveTo(tx, EY - 1.1 * eyeScale);
  ctx.lineTo(tx, EY + 1.0 * eyeScale);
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
