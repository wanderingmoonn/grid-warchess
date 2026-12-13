/**
 * 黑暗动乱扩展 · 影系三兵。
 *
 * ── 三件是一套，不是三个不同的怪 ──────────────────────────────────
 *
 * 设计原文（`dark-turmoil-packs.ts` «五、影系»）：
 *   蚀影：**被暗影侵蚀的生物**。55 血、慢、近战。有实体，只是被黑色盖住了。
 *   暗影：**一团会杀人的影子**。30 血、甲 16、快、范围 2、在空中。没有实体。
 *   影主：影系顶点，220 血、范围 4、会生出暗影。在空中。
 *
 * 所以三件要读成**同一个东西的三个阶段**：
 *
 *     蚀影 = 还有实体   —— 能看出是个生物（有四肢、有头），只是全身黑了
 *     暗影 = 只剩轮廓   —— 没有实体，只有"形状"，边上是散开的
 *     影主 = 有了意图   —— 有眼睛、有冠、像在指挥，是"人形"但没有脸
 *
 * ⚠️ **判据**：三件并排，要能看出"这是同一套东西越来越不像东西"。
 * 如果三件各画各的（一个兽、一个鬼、一个王），那就是三套设计，不是一套。
 *
 * ── 和骨系的分工 ────────────────────────────────────────────────
 *
 * 骨系 = **亮骨头 + 黑红**（新鲜点化）。
 * 影系 = **纯黑紫 + 暗红眼**，没有一处亮骨头。
 * 两个包在同一张图上，一眼要能分出"这是骨头那个"还是"影子那个"。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { SHADOW } from './palette.ts';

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

/* ───────────────────────────── 暗影 ───────────────────────────── */

/**
 * 暗影：一团会杀人的影子。
 *
 * ── 第一版是"黑蛋"，错在哪 ──────────────────────────────────────
 *
 * 我按"影子 = 一团雾"画了三层渐变椭圆，结果读成**黑蘑菇 / 黑蛋**，
 * 顶上两缕散烟还变成了"触角"。不像敌人，像个道具。
 *
 * ── 正确的读法：影子该有**人的轮廓** ────────────────────────────
 *
 * 影系三件是**同一套东西的三个阶段**：
 *   蚀影 = 有实体的人（全身被黑盖住）
 *   暗影 = **从人形上剥下来的黑**（有人的形状，没有实体）
 *   影主 = 人形 + 冠 + 眼睛（有了意图）
 *
 * 所以暗影的骨架必须是**人形剪影**，只是边缘化开。
 * 一团没有形状的雾，观众读不出"这是刚才那个人的影子"。
 *
 * ── 画法：先剪影，再糊雾，最后只留眼睛 ──────────────────────────
 *
 *   ① 人形剪影（深色，**边缘用多层半透明叠**，不是一笔实线）
 *   ② 在剪影上盖两团偏亮的雾（让内部不完全黑，读得出"影"不是"纸片"）
 *   ③ 边缘往外化（几团很淡的散影贴在轮廓外）
 *   ④ 两只眼睛——全图唯一清晰的东西
 */
export function paintShade(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  /* ⚠️ 自定义画笔必须自己 translate + scale（核心不会替我们摆位置）。 */
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  /*
   * 悬空：`opts.y` 已含核心给的 10 单位抬升。
   * 再往上 1.5 让它"浮着"而不是"站着"（影子不该踩着地）。
   */
  const LIFT = 1.5;
  const B = '#20182a';        // 剪影主色（比 SHADOW.body 更深，剪影要压得住）
  const B2 = '#2c2338';       // 剪影亮部（左上受光那一侧）

  /* ① 托底：脚下一小圈自己散开的黑影——影子的"根" */
  ctx.save();
  ctx.globalAlpha *= 0.5;
  blob(ctx, 0.3, 0.3, 6.4, 2.3, '#181020', 0.88);
  blob(ctx, -2.0, 0.7, 3.0, 1.4, '#221a2e', 0.55);
  ctx.restore();

  ctx.translate(0, -LIFT);

  /*
   * ② 人形剪影。
   *
   * 坐标照**标准人体**（脚 0 / 胯 -7.8 / 肩 -14.8 / 头 -17.4），
   * 理由是"影系三件是同一套"——蚀影和影主都按这套骨架画，
   * 暗影要是自己拍一套，并排就看出不是一家。
   *
   * ⚠️ 但**不画腿的细节**：影子没有腿，只有"往下收窄的一段"。
   * 画成两根腿骨反而像骷髅（那是骨系）。
   */
  /* 下半身：从胯往下收成一片（不是两条腿） */
  ctx.beginPath();
  ctx.moveTo(-2.5, -8.2);
  ctx.lineTo(2.5, -8.2);
  ctx.quadraticCurveTo(2.0, -4.0, 1.2, -0.6);
  ctx.quadraticCurveTo(0.0, 0.4, -1.2, -0.6);
  ctx.quadraticCurveTo(-2.0, -4.0, -2.5, -8.2);
  ctx.closePath();
  ctx.fillStyle = B;
  ctx.fill();

  /* 躯干：肩宽腰窄（上宽下窄的梯形，但肩是圆的） */
  ctx.beginPath();
  ctx.moveTo(-3.4, -14.6);
  ctx.quadraticCurveTo(-3.9, -11.6, -2.6, -8.4);
  ctx.lineTo(2.6, -8.4);
  ctx.quadraticCurveTo(3.9, -11.6, 3.4, -14.6);
  ctx.quadraticCurveTo(0.0, -15.6, -3.4, -14.6);
  ctx.closePath();
  ctx.fillStyle = B;
  ctx.fill();

  /* 头：不是圆，是**略微拉长的一块**（影子没有五官，但有"头"的形状） */
  ctx.beginPath();
  ctx.ellipse(0.1, -17.2, 2.0, 2.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = B;
  ctx.fill();
  /* 颈：一小段连接（不画就是"头飘着"） */
  ctx.fillRect(-0.9, -15.6, 1.9, 1.4);

  /* 左臂：垂着，末端化开（不画手——影子的手是"没有的"） */
  ctx.beginPath();
  ctx.moveTo(-3.2, -14.2);
  ctx.quadraticCurveTo(-4.6, -11.4, -4.2, -7.4);
  ctx.quadraticCurveTo(-3.6, -6.8, -3.0, -8.0);
  ctx.quadraticCurveTo(-3.2, -11.2, -2.4, -14.0);
  ctx.closePath();
  ctx.fillStyle = B;
  ctx.fill();

  /* 右臂：**抬起来往前伸**（这是"会杀人"的姿态，和修士的垂手区分开） */
  ctx.beginPath();
  ctx.moveTo(3.2, -14.2);
  ctx.quadraticCurveTo(5.0, -13.4, 5.9, -11.0);
  ctx.quadraticCurveTo(5.2, -10.4, 4.4, -11.2);
  ctx.quadraticCurveTo(3.6, -12.8, 2.4, -13.8);
  ctx.closePath();
  ctx.fillStyle = B;
  ctx.fill();

  /* ③ 剪影左上受光：一块很淡的亮部（不画这个，整个人是一块死黑） */
  ctx.save();
  ctx.globalAlpha *= 0.55;
  blob(ctx, -1.6, -13.4, 2.6, 4.2, B2, 0.85);
  blob(ctx, -0.4, -16.6, 1.4, 1.7, B2, 0.7);
  ctx.restore();

  /* ④ 边缘往外化：几团很淡的散影贴在轮廓外，让边界**不闭合** */
  ctx.save();
  ctx.globalAlpha *= 0.5;
  blob(ctx, -3.8, -12.0, 2.6, 3.4, '#241c30', 0.75);
  blob(ctx, 4.0, -12.6, 2.4, 3.0, '#241c30', 0.7);
  blob(ctx, 0.4, -19.4, 2.8, 2.2, '#241c30', 0.6);   // 头顶往上散
  blob(ctx, -1.2, -2.4, 2.6, 2.0, '#241c30', 0.6);   // 脚下散成一片
  ctx.restore();

  /* ⑤ 眼睛：**全图唯一清晰的东西**
   *
   * 两道横向细缝，不是圆点——圆点像"眼睛"，细缝像"在盯着你"。
   * 没有瞳孔、没有高光：影子的眼神不会眨，也不会反射光。
   */
  for (const ex of [-0.9, 1.1]) {
    /* 眼周压黑一圈：眼睛必须比周围更暗，才"从影里透出来" */
    blob(ctx, ex, -17.3, 1.5, 1.2, '#0a0610', 0.94);
    ctx.fillStyle = SHADOW.glow;
    ctx.globalAlpha *= 0.95;
    ctx.fillRect(ex - 0.62, -17.5, 1.24, 0.44);
    /* 亮芯：中间一小段 */
    ctx.fillStyle = '#e0616e';
    ctx.fillRect(ex - 0.2, -17.44, 0.4, 0.3);
    ctx.globalAlpha /= 0.95;
  }

  /* ⑥ 最后：几缕从身体边缘飘出去的须（起点在轮廓**外**，不穿身体） */
  ctx.globalAlpha *= 0.75;
  for (const [x0, y0, x1, y1, w] of [
    [-4.2, -11.0, -7.4, -8.4, 0.85],
    [5.0, -10.6, 7.6, -8.8, 0.7],
    [-2.4, -15.4, -5.6, -19.0, 0.6],
  ] as const) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(44,35,56,0.9)');
    g.addColorStop(1, 'rgba(36,28,48,0)');
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) / 2 - 0.6, (y0 + y1) / 2 - 1.4, x1, y1);
    ctx.strokeStyle = g;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  ctx.restore();
}

/* ───────────────────────────── 蚀影 ───────────────────────────── */

/**
 * 蚀影：被暗影侵蚀的生物。
 *
 * ── 它和暗影的关系 ──────────────────────────────────────────────
 *
 * 暗影 = **纯影子**（人形剪影，边缘化开，啥都不剩）。
 * 蚀影 = **还有肉体的那种**（侵蚀到一半，形体还在）。
 *
 * 所以：暗影的身体是"一个色的剪影"，蚀影的身体必须**有面**——
 * 能看出这块是躯干、那块是四肢，暗影盖在上面但盖不满。
 *
 * ── 为什么画成**四足兽**，不是人 ────────────────────────────────
 *
 * "被暗影侵蚀的生物"原文没说是什么。画成人的话它和暗影、影主太像，
 * 三件并排就是"三个黑影"，分不出阶段。
 * 画成趴着的四足兽：**蚀影是兽 → 暗影是人的影子 → 影主是人的王**，
 * 三个形状完全不同，一眼就知道是三个不同的东西。
 *
 * 而且它 `move: 2`、近战、55 血——**慢而硬**，趴着的重物才符合。
 *
 * ── 它没有"眼睛发亮" ────────────────────────────────────────────
 *
 * 暗影和影主都有红眼睛（有意图）。蚀影**没有**——它就是一团会动的侵蚀物，
 * 还没"醒"。这一条是三件里唯一的、最可靠的分档标志。
 * 它只有**背脊上几道裂缝**在透红（侵蚀还没吃透，从裂缝里漏出来）。
 */
export function paintShadowBeast(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  const B = '#241c2c';        // 体内暗处
  const L = '#3a3048';        // 受光的皮（左上）
  const RIM = '#4a3f5c';      // 背脊边缘（最亮的一条，读"有体积"）

  /* ① 地上的影子（四足兽贴地，影子是一个**拉长的椭圆**，不是圆） */
  ctx.save();
  ctx.globalAlpha *= 0.45;
  blob(ctx, 0.6, 0.5, 8.4, 2.6, '#1a1422', 0.9);
  ctx.restore();

  /*
   * ② 身体：**趴着的四足**
   *
   * 坐标逻辑（照"一格 = 一个体的宽度"给）：
   *   躯干   y -9 ~ -3，x -5 ~ 4.6（前后长）
   *   前腿   x 3.2 附近往下
   *   后腿   x -4.2 附近往下
   *   头     在最右（朝右，要够低——趴着的东西头不会抬很高）
   *
   * 朝向照规矩：**一律画成朝右**，朝左由 `opts.facing` 镜像。
   */
  /* 躯干：一个前高后低的梨形（前面壮、后面瘦） */
  ctx.beginPath();
  ctx.moveTo(-5.2, -6.4);
  ctx.quadraticCurveTo(-5.6, -9.6, -2.6, -10.4);
  ctx.quadraticCurveTo(0.6, -11.2, 3.4, -10.6);
  ctx.quadraticCurveTo(4.8, -9.4, 4.6, -7.0);
  ctx.quadraticCurveTo(3.0, -3.2, 0.0, -3.0);
  ctx.quadraticCurveTo(-3.0, -3.2, -5.2, -6.4);
  ctx.closePath();
  ctx.fillStyle = B;
  ctx.fill();

  /* 受光的背：一块偏亮的区域，从肩一路到腰（读"这是个立体的背"） */
  ctx.save();
  ctx.globalAlpha *= 0.75;
  blob(ctx, -0.6, -9.6, 4.6, 2.6, L, 0.85);
  ctx.restore();

  /* ③ 四条腿：前两条粗、后两条细（趴着时后腿是蜷的，所以短） */
  /*
   * ⚠️ 第一版四条腿是等宽的矩形，画出来像"桌子腿"。
   * 腿必须**上粗下细 + 有一道折**：膝盖是四足兽的读图关键，
   * 直的腿在这套斜俯视里一定是"柱子"。
   */
  for (const [x, top, knee, bot, w, hi] of [
    [2.9, -5.4, -2.6, -0.1, 1.9, true],    // 右前
    [1.0, -5.0, -2.4, -0.2, 1.4, false],   // 左前（被挡，暗）
    [-3.3, -4.8, -2.2, -0.1, 1.7, true],   // 右后
    [-4.7, -4.4, -2.0, -0.2, 1.2, false],  // 左后
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(x - w / 2, top);
    ctx.lineTo(x + w / 2, top);
    ctx.quadraticCurveTo(x + w * 0.42, knee, x + w * 0.22, bot);   // 后缘收到细
    ctx.lineTo(x - w * 0.22, bot);
    ctx.quadraticCurveTo(x - w * 0.46, knee, x - w / 2, top);      // 前缘
    ctx.closePath();
    ctx.fillStyle = hi ? B : '#1c1624';
    ctx.fill();
  }

  /* ④ 头：低垂、朝右前方（**扁而宽**，不是人的圆头） */
  ctx.beginPath();
  ctx.moveTo(3.6, -10.4);
  /* 头顶：往前推到 7.8，比躯干最前端还远一点（兽的头是"伸出去"的） */
  ctx.quadraticCurveTo(6.2, -11.0, 7.4, -9.6);
  /* 吻部：往下垂一点，末端收窄 */
  ctx.quadraticCurveTo(8.2, -8.6, 7.6, -7.6);
  /* 下颌：往回收到脖子 */
  ctx.quadraticCurveTo(6.4, -6.9, 5.0, -7.0);
  ctx.quadraticCurveTo(4.2, -7.6, 3.6, -8.6);
  ctx.closePath();
  ctx.fillStyle = B;
  ctx.fill();
  /* 吻端一道暗：让"头"和"脖子"分开，不然连成一块 */
  ctx.beginPath();
  ctx.moveTo(5.6, -7.2);
  ctx.lineTo(7.4, -7.7);
  ctx.strokeStyle = 'rgba(12,8,18,0.55)';
  ctx.lineWidth = 0.5;
  ctx.stroke();
  /* 头顶到脖颈的一道边缘高光：这是"有体积"的关键，缺了会像剪影纸片 */
  ctx.beginPath();
  ctx.moveTo(1.6, -10.6);
  ctx.quadraticCurveTo(4.6, -10.8, 6.8, -9.2);
  ctx.strokeStyle = RIM;
  ctx.lineWidth = 0.7;
  ctx.lineCap = 'round';
  ctx.stroke();

  /*
   * ⑤ 背脊上三道裂缝（**这是蚀影唯一的"红"**）
   *
   * 它没有红眼睛——那是暗影和影主的分档标志。
   * 侵蚀还没吃透这具身体，所以红是从**背脊的裂口里漏出来**的，
   * 不是长在脸上。位置在背上，也符合"从上面压下来侵蚀它"。
   */
  for (const [x, y, w, h] of [
    [-2.4, -10.0, 1.5, 0.5],
    [0.2, -10.4, 1.8, 0.6],
    [2.6, -10.0, 1.2, 0.45],
  ] as const) {
    ctx.fillStyle = 'rgba(190,60,50,0.45)';
    ctx.fillRect(x - w * 0.3, y - h * 0.5, w * 1.6, h * 2.0);
    ctx.fillStyle = '#a8281c';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#e05a3c';
    ctx.fillRect(x + w * 0.2, y + h * 0.22, w * 0.55, h * 0.5);
  }

  /* ⑥ 背上冒出的暗影：**它还连着那个"影子"**（阶段感）
   *
   * 三缕很短的、往上的暗雾——暗示"下面那团暗影就是从它身上长出来的"。
   * 不做长，否则又变成"触角"（暗影第一版栽过）。
   */
  /*
   * ⚠️ 第一版三根，又变成了"触角"（暗影第一版栽在同一个地方）。
   *
   * **只留一根**，而且很短、很淡：它只是"这具兽身上还连着暗影"的一个暗示，
   * 不需要三根来强调。三根一定读成角。
   */
  ctx.save();
  ctx.globalAlpha *= 0.45;
  {
    const x0 = -0.4, x1 = -1.8, h = -14.6;
    const g = ctx.createLinearGradient(x0, -10.6, x1, h);
    g.addColorStop(0, 'rgba(58,48,72,0.85)');
    g.addColorStop(1, 'rgba(58,48,72,0)');
    ctx.beginPath();
    ctx.moveTo(x0, -10.6);
    ctx.quadraticCurveTo(x1 - 0.8, -12.4, x1, h);
    ctx.strokeStyle = g;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();

  /* ⑦ 腹下的暗影：贴地处化开（"它贴在地上"的信号） */
  ctx.save();
  ctx.globalAlpha *= 0.5;
  blob(ctx, 0.0, -1.6, 6.6, 1.8, '#160f1e', 0.85);
  ctx.restore();

  ctx.restore();
}

/* ───────────────────────────── 影主 ───────────────────────────── */

/**
 * 影主：影系的顶点。
 *
 * ── 它在三件里的位置 ────────────────────────────────────────────
 *
 *   蚀影 = **兽**（趴着，有肉，被侵蚀到一半）
 *   暗影 = **人的影子**（人形，没有实体，只剩形状）
 *   影主 = **人的王**（人形 + 冠 + 眼睛 + 会生出暗影）
 *
 * 所以它必须比暗影**更"像一个人"，同时又更不像活人**：
 *
 *   ① **有冠**：暗影不能有（第一版给暗影画了三个尖，读成"戴皇冠的幽灵"，
 *      因为冠是影主的专利）。冠用**三根往后倒的尖**，不是正立的王冠
 *      ——正立王冠太"国王"，倒着的是"某种东西从它头上长出来"。
 *   ② **有形的手**：暗影的手臂末端是化开的；影主要有**爪**
 *      ——它已经能"抓"了（会生暗影、会指挥）。
 *   ③ **更厚**：暗影是"一片薄雾"，影主要读成"有厚度的一坨"，
 *      所以主体在剪影上再盖一层中亮的雾，让它不那么"平"。
 *   ④ **眼睛更大更亮**：220 血的 boss（相对这一支而言），
 *      眼神要能压住场。
 *
 * ── 它也是空中单位 ──────────────────────────────────────────────
 *
 * `layer: 'air'`，所以 `opts.y` 已含 10 单位抬升。和暗影一样再抬一点，
 * 但**比暗影抬得低**——它是"主"，压得住，不该飘得比手下还高。
 */
export function paintShadowLord(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  /* 比暗影（1.5）低一点：它是"主"，压得住 */
  const LIFT = 0.8;
  /*
   * **整体放大 1.18**（2026-12-13）：220 血的顶点，和 30 血的暗影一样大
   * 是说不通的。三件并排时，体量本身就是身份的一部分。
   * 放大以脚底为原点，所以脚还踩在格心上。
   */
  ctx.scale(1.18, 1.18);
  const B = '#1d1626';        // 主体（比暗影更深，读"更厚"）
  const B2 = '#332a42';       // 受光面
  const RIM = '#4e4066';      // 轮廓亮边（金紫，这是影主的"贵"）

  /* ① 托底：一团**大而稳**的暗影（比暗影宽，读"这个体量大"） */
  ctx.save();
  ctx.globalAlpha *= 0.55;
  blob(ctx, 0.3, 0.4, 7.8, 2.8, '#171020', 0.9);
  blob(ctx, -2.4, 0.8, 3.6, 1.6, '#211a2c', 0.6);
  ctx.restore();

  ctx.translate(0, -LIFT);

  /*
   * ② 身体剪影（照标准人体：胯 -7.8 / 肩 -14.8 / 头 -17.4）
   *
   * ⚠️ 和暗影的区别只有三处，但这三处必须做到位，否则就是"暗影放大版"：
   *   · 肩更宽（披着一层）
   *   · 下摆更长（到脚踝，像一件拖地的袍/披风）
   *   · 有形的手
   */
  /* 下摆：一件**拖到地上**的暗影袍，比暗影那片"收窄的腿"宽得多 */
  ctx.beginPath();
  ctx.moveTo(-3.2, -9.0);
  ctx.lineTo(3.2, -9.0);
  ctx.quadraticCurveTo(4.2, -5.0, 4.6, -0.4);
  ctx.quadraticCurveTo(0.0, 1.2, -4.6, -0.4);
  ctx.quadraticCurveTo(-4.2, -5.0, -3.2, -9.0);
  ctx.closePath();
  ctx.fillStyle = B;
  ctx.fill();
  /* 下摆的褶皱：两道竖线，读"这是一块布"不是"一个色块" */
  ctx.beginPath();
  ctx.moveTo(-1.6, -8.6); ctx.quadraticCurveTo(-2.0, -4.4, -2.2, -0.6);
  ctx.moveTo(1.4, -8.6); ctx.quadraticCurveTo(1.8, -4.4, 2.2, -0.8);
  ctx.strokeStyle = 'rgba(12,8,18,0.5)';
  ctx.lineWidth = 0.45;
  ctx.stroke();

  /* 躯干：肩**比暗影宽 0.6**（叠了一层"披"） */
  ctx.beginPath();
  ctx.moveTo(-4.0, -14.8);
  ctx.quadraticCurveTo(-4.6, -11.6, -3.2, -8.8);
  ctx.lineTo(3.2, -8.8);
  ctx.quadraticCurveTo(4.6, -11.6, 4.0, -14.8);
  ctx.quadraticCurveTo(0.0, -16.0, -4.0, -14.8);
  ctx.closePath();
  ctx.fillStyle = B;
  ctx.fill();

  /* ③ 肩上披风：从两肩往下淌的一层（这是"厚度"的主要来源） */
  ctx.beginPath();
  ctx.moveTo(-4.2, -15.0);
  ctx.quadraticCurveTo(-5.4, -12.0, -4.6, -8.0);
  ctx.quadraticCurveTo(-2.6, -7.4, -1.8, -8.6);
  ctx.quadraticCurveTo(-3.0, -12.0, -2.6, -14.6);
  ctx.closePath();
  ctx.fillStyle = B2;
  ctx.globalAlpha *= 0.85;
  ctx.fill();
  ctx.globalAlpha /= 0.85;

  /* 头：比暗影的窄一点、高一点（不是圆球，是"有下颌的一张脸"） */
  ctx.beginPath();
  ctx.moveTo(-1.9, -16.0);
  ctx.quadraticCurveTo(-2.1, -19.4, 0.1, -19.8);
  ctx.quadraticCurveTo(2.2, -19.4, 2.0, -16.0);
  ctx.quadraticCurveTo(0.0, -15.2, -1.9, -16.0);
  ctx.closePath();
  ctx.fillStyle = B;
  ctx.fill();
  /* 颈 */
  ctx.fillRect(-1.0, -16.2, 2.0, 1.8);

  /* ④ 冠：**三根往后倒的尖**（不是正立王冠）
   *
   * 这是影主唯一的"身份"标志，也是暗影绝对不该有的东西。 */
  /*
   * ⚠️ 尖要**往后倒**（朝 -x，即背后），不能往上竖。
   * 上一版 x1 给了 -3.6 / 0 / +3.4，其中后两根几乎是往上或往前的，
   * 画出来就是个"正立的王冠"，读成国王——那是另一个物种。
   *
   * 现在三根**全部朝后**（x1 都小于 x0），而且越靠后越长：
   * "某种东西从它头上往背后长出去"，这是怪物，不是君主。
   */
  for (const [x0, x1, y1, w] of [
    [1.4, 0.6, -23.2, 1.4],
    [0.2, -2.6, -24.0, 1.6],
    [-1.4, -4.8, -22.4, 1.3],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(x0 - w * 0.5, -19.2);
    ctx.lineTo(x0 + w * 0.5, -19.4);
    ctx.quadraticCurveTo(x1 * 0.35, -22.6, x1, y1);
    ctx.closePath();
    ctx.fillStyle = B;
    ctx.fill();
    /* 冠尖的亮边：让"长出来的东西"有轮廓 */
    ctx.beginPath();
    ctx.moveTo(x0 + w * 0.5, -19.4);
    ctx.lineTo(x1, y1);
    ctx.strokeStyle = RIM;
    ctx.lineWidth = 0.5;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  /* ⑤ 手臂：**有形的手（爪）**，暗影没有这个 */
  /* 左臂：垂着，末端三根短爪 */
  ctx.beginPath();
  ctx.moveTo(-3.8, -14.4);
  ctx.quadraticCurveTo(-5.4, -11.6, -5.0, -7.2);
  ctx.lineTo(-3.8, -7.0);
  ctx.quadraticCurveTo(-4.2, -11.4, -2.8, -14.2);
  ctx.closePath();
  ctx.fillStyle = B;
  ctx.fill();
  for (const [dx, dy] of [[-0.6, 1.4], [-0.1, 1.9], [0.5, 1.3]] as const) {
    ctx.beginPath();
    ctx.moveTo(-4.5 + dx - 0.2, -7.2);
    ctx.lineTo(-4.5 + dx + 0.2, -7.2);
    ctx.lineTo(-4.5 + dx * 1.5, -7.2 + dy);
    ctx.closePath();
    ctx.fillStyle = B;
    ctx.fill();
  }

  /* 右臂：**抬起来，往前伸，五指张开**（"在指挥"的手势） */
  ctx.beginPath();
  ctx.moveTo(3.8, -14.4);
  ctx.quadraticCurveTo(5.8, -13.6, 6.8, -10.8);
  ctx.lineTo(5.7, -10.2);
  ctx.quadraticCurveTo(4.8, -12.4, 2.9, -13.6);
  ctx.closePath();
  ctx.fillStyle = B;
  ctx.fill();
  /* 手指：五根，扇开（这是"指挥"和"抓"的区别） */
  for (const [ang, len] of [[-0.5, 2.4], [-0.15, 2.8], [0.2, 2.7], [0.55, 2.3], [0.9, 1.8]] as const) {
    const bx = 6.3, by = -10.6;
    ctx.beginPath();
    ctx.moveTo(bx - 0.22, by - 0.18);
    ctx.lineTo(bx + 0.22, by + 0.18);
    ctx.lineTo(bx + Math.cos(ang) * len, by + Math.sin(ang) * len);
    ctx.closePath();
    ctx.fillStyle = B;
    ctx.fill();
  }

  /* ⑥ 厚度：在剪影上盖一层中亮的雾（暗影没有这一层，所以它"薄"） */
  ctx.save();
  ctx.globalAlpha *= 0.5;
  blob(ctx, -1.0, -12.6, 3.4, 5.0, B2, 0.8);
  blob(ctx, 0.4, -17.4, 1.8, 2.0, B2, 0.6);
  ctx.restore();

  /* ⑦ 轮廓亮边：肩、头顶、下摆各一道（这是"贵"的来源，一条就够） */
  ctx.beginPath();
  ctx.moveTo(-4.0, -14.8);
  ctx.quadraticCurveTo(-2.0, -16.0, 0.0, -15.9);
  ctx.moveTo(-1.6, -19.0);
  ctx.quadraticCurveTo(0.2, -20.0, 1.8, -18.9);
  ctx.strokeStyle = RIM;
  ctx.lineWidth = 0.55;
  ctx.lineCap = 'round';
  ctx.stroke();

  /* ⑧ 眼睛：**比暗影大**，而且有一道往外渗的红（它在"看"） */
  for (const ex of [-1.0, 1.2]) {
    blob(ctx, ex, -17.6, 1.7, 1.4, '#08050e', 0.95);
    ctx.fillStyle = '#e0616e';
    ctx.globalAlpha *= 0.95;
    ctx.fillRect(ex - 0.72, -17.85, 1.44, 0.56);
    ctx.fillStyle = '#ffb0a0';
    ctx.fillRect(ex - 0.26, -17.78, 0.52, 0.4);
    ctx.globalAlpha /= 0.95;
    /* 眼下一道很短的渗痕：读"红从眼里流出来一点" */
    const g = ctx.createLinearGradient(ex, -17.3, ex + 0.3, -15.4);
    g.addColorStop(0, 'rgba(224,97,110,0.7)');
    g.addColorStop(1, 'rgba(224,97,110,0)');
    ctx.beginPath();
    ctx.moveTo(ex + 0.3, -17.3);
    ctx.lineTo(ex + 0.5, -15.4);
    ctx.strokeStyle = g;
    ctx.lineWidth = 0.42;
    ctx.stroke();
  }

  /* ⑨ 脚边几缕往下垂的暗影（"它在飘着，但有什么在往下掉"） */
  ctx.save();
  ctx.globalAlpha *= 0.6;
  for (const [x0, x1, len] of [[-3.4, -4.0, 3.2], [2.8, 3.6, 2.6], [0.2, 0.6, 4.0]] as const) {
    const g = ctx.createLinearGradient(x0, -1.0, x1, -1.0 + len);
    g.addColorStop(0, 'rgba(51,42,66,0.85)');
    g.addColorStop(1, 'rgba(51,42,66,0)');
    ctx.beginPath();
    ctx.moveTo(x0, -1.0);
    ctx.quadraticCurveTo((x0 + x1) / 2 + 0.5, -1.0 + len * 0.5, x1, -1.0 + len);
    ctx.strokeStyle = g;
    ctx.lineWidth = 0.9;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore();
}
