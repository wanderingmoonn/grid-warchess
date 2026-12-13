/**
 * 黑暗动乱扩展 · 骨系三兵。
 *
 * ── 这一套要读成什么 ──────────────────────────────────────────────
 *
 * 设计原文在 `src/core/dark-turmoil-packs.ts`：
 *   骸骨：一具被驱动的骨架。慢、近战、会吞血肉长成尸骸。
 *   尸骸：拼装物。中程、溅射 1、会吞暗影长成不详、死了还掉零件。
 *   不详：残次品。会飞、会跳、杀了东西还要现场拼出一支小队。
 *
 * 骨系的读法只有一个字：**歪**。修真包的修士全站得端正、对称、有礼制，
 * 骨系必须塌下去、歪着、左右不对称——这是"这不是活人"的全部表达。
 * 只要画成"端正的骷髅兵"，就和修士混了。
 *
 * ── 2026-12-13 第二版：比例和姿态**照抄现成的骷髅兵** ──────────────
 *
 * 用户原话：「身体比例相关应该可以直接抄标准人体，其他部分的美术资源
 * 应该有可以直接抄的身体姿态，这些东西应该都不需要自己重新搞一套。」
 *
 * 第一版我自己拍了一套关节高度、按想象画躯干和腿，结果大头、宽胸、短腿，
 * 还得靠 1.35 倍缩放硬撑到和修士一样高。**全删了。**
 *
 * 现在照抄 `angled-units-fantasy-era2a.ts` 的 `drawSkeletonWarrior` 坐标 ——
 * 仓库里本来就有一个骷髅兵（奇幻时代 2 级），那就是标准人体：
 *
 *     脚底   0            胯 -7.8        肩 -14.8      头中心 -17.4
 *     肋骨笼 -14.8 ~ -10.2（**半宽只有 2.2**）
 *     头颅   高 3.4、半宽 1.8，两个眼窝各 0.85×0.75
 *     腿     胯 ±1.3 → 脚 ±2.0（细骨，没有脚掌）
 *
 * 修这一版踩实的两个数字：
 *   · **肋骨笼是 ±2.2，不是 ±3.4**。第一版把三条横骨拉到 ±3.4，
 *     白杠横穿整个身子，读起来是夹板/绷带，不像胸腔。
 *     用户原话：「胸腔用三条横杠就行了，现在的问题是太长了」。
 *   · **不要放大**。那个骷髅兵本来就是标准尺寸，放大就比修士高一头。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { getAngledUnitTeamPalette } from '../angled-units.ts';
import { poly } from '../cultivation/parts.ts';
import { BONE, EDGE, EDGE_SOFT } from './palette.ts';

/* ───────────────────────── 公共：脚下的环和血条 ───────────────────────── */

/**
 * 阵营环 + 血条。
 *
 * ⚠️ **自定义画笔必须自己画**：`paintAngledUnit` 碰到自定义画笔会
 * `return custom(ctx, opts)` 直接返回，内置那套环、血条、选中角标全都不画
 * （见 `angled-units.ts:553`）。修真包只补了环，血条一直用默认高度——
 * 这个包有 9 个空中单位，血条压在地面位置会横穿身体，所以血条也自己画。
 *
 * @param barY 血条中心高度（负数 = 往上）。标准人体头顶约 -18.5，给 -22 左右。
 */
function drawRingAndBar(
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
  rx: number, ry: number, barY: number,
): void {
  const selected = opts.selected, target = opts.target;
  const pal = getAngledUnitTeamPalette(opts.owner, opts.dim);
  ctx.save();
  /* 空中：环投在下方地面，而且未选中时是虚线（和核心同一条口径）。 */
  if (opts.airborne && !selected && !target) ctx.setLineDash([3.2, 2.2]);
  ctx.beginPath();
  ctx.ellipse(0, opts.airborne ? 10.2 : 0.6,
    selected || target ? rx + 1.6 : rx, selected || target ? ry + 0.8 : ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = selected ? 'rgba(210,236,248,0.58)'
    : target ? 'rgba(248,224,214,0.58)' : pal.ringFill;
  ctx.fill();
  ctx.strokeStyle = selected ? '#1f6c96' : target ? '#c4322b' : pal.ring;
  ctx.lineWidth = selected || target ? 1.85 : opts.airborne ? 1.0 : 1.05;
  ctx.stroke();
  ctx.restore();

  /* 血条（始终正立，不跟身体一起歪）。 */
  const barW = 19, barH = 2.6, barX = -barW / 2;
  ctx.fillStyle = 'rgba(28,25,20,0.88)';
  ctx.beginPath();
  ctx.roundRect(barX - 0.8, barY - 0.8, barW + 1.6, barH + 1.6, 1.2);
  ctx.fill();
  const ratio = Math.max(0, Math.min(1, opts.maxHp > 0 ? opts.hp / opts.maxHp : 1));
  ctx.fillStyle = '#524b42';
  ctx.fillRect(barX, barY, barW, barH);
  /* 这个包的血条是**暗蚀红**，不是游戏的绿色——骨头不流绿色的血。 */
  ctx.fillStyle = ratio > 0.25 ? '#7d2a34' : '#c9424c';
  ctx.fillRect(barX, barY, barW * ratio, barH);
}

/* ───────────────────────────── 标准人体 ───────────────────────────── */

/**
 * 标准人体坐标 —— **逐行照抄 `drawSkeletonWarrior`**（fantasy-era2a.ts:677）。
 *
 * 这几行是"和全场所有兵站在一个水平线上"的唯一保证。
 * 要改身材就改这里，别在各个零件里各自拍数字。
 */
const SK = {
  /** 脚底 */
  foot: 0,
  /** 胯（腿根） */
  hip: -7.8,
  /** 骨盆下沿 */
  pelvisBot: -5.8,
  /** 肩线 */
  chest: -14.8,
  /** 胸腔下沿 */
  ribBot: -10.2,
  /** 头中心 */
  headY: -17.4,
  /** 肋骨笼半宽 —— **±2.2。第一版写成 ±3.4，就成夹板了。** */
  ribHalf: 2.2,
} as const;

/* ───────────────────────────── 骸骨 ───────────────────────────── */

/**
 * 骸骨：一具被驱动的骨架。
 *
 * ── 怎么画才像"骨架"而不是"骷髅兵" ────────────────────────────────
 *
 * 修真包踩过第 8 条：**一格大小别画需要认细节的形态**。骨头缩到 15 像素
 * 就是一坨白，所以不画逐根肋条——**脊柱 + 三条横骨**，横骨之间留缝，
 * 缝才是"空"。横骨不能宽过肋骨笼（±2.2），宽了就是绷带。
 *
 * 三处身份标志，少一个就读成"穿白衣服的人"：
 *   ① **头骨有两个黑洞眼**（不是一条眼线）
 *   ② **手是爪**（三根骨，不是手掌）
 *   ③ **腿只有骨头，没有脚掌**（脚是尖的）
 *
 * 姿态：**歪**。肩膀一高一低、头偏到一侧、左手垂右手伸。
 * 这不是"画歪了"，这是设计——但**歪的是姿态，不是骨架比例**。
 */
export function paintBoneSkeleton(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  /* ⚠️ 自定义画笔必须自己做 translate + scale（核心不会替你摆位置）。 */
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;

  /* 标准人体头顶约 -18.5（头中心 -17.4 + 颅高一半），血条给 -22。 */
  drawRingAndBar(ctx, opts, 10.2, 4.4, -21);

  ctx.scale(opts.facing, 1);

  /* 整体微倾 4°。**只倾斜，不缩放**——比例照抄标准人体。 */
  ctx.rotate(-0.07);

  const bone = BONE.body;
  const boneDark = BONE.dark;
  const boneLit = BONE.light;
  /* 骨头缝里的脏绿——只用在关节和骨缝，多了就成绿骷髅了。 */
  const grime = BONE.glow;

  /* ── ① 影子（贴地，先画） ───────────────────────────────────── */
  ctx.beginPath();
  ctx.ellipse(0.4, 0.4, 4.6, 1.7, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(22,18,14,0.34)';
  ctx.fill();

  /* ── ② 腿骨 ─────────────────────────────────────────────────
   *
   * **照抄标准人体的一根直线**（`drawSkeletonWarrior` 第 681~684 行）：
   *     胯 -1.3 → 脚 -2.0，一根细骨，没有膝盖、没有脚掌。
   *
   * ⚠️ 第一版把它拆成"大腿 + 小腿 + 膝盖骨"，而且脚拉到 ±3.15——
   * 标准人体的脚只比胯宽 0.7，我宽了 3 倍，两条腿劈成大八字。
   * 用户那句话的意思就是这个：**别自己搞一套，照抄**。
   *
   * 唯一保留的改动：左脚比标准再偏 0.25（完全对称就"端正"了，那不是骨系）。
   */
  /*
   * 腿根给到 ±1.9（骨盆下沿是 ±2.25）——比标准人宽一点点，
   * 因为我们的骨盆下沿压了一道暗边，腿根太细会被它吞掉上半截、
   * 看起来像"腿从骨盆下面断开"（2026-12-13 第三版撞上）。
   */
  poly(ctx, [
    [-1.9, SK.hip + 0.2], [-0.9, SK.hip + 0.2],
    [-2.3, SK.foot - 0.1], [-2.9, SK.foot - 0.5],
  ], bone, EDGE, 0.5);
  poly(ctx, [
    [0.9, SK.hip + 0.2], [1.9, SK.hip + 0.2],
    [2.05, SK.foot - 0.1], [1.35, SK.foot - 0.5],
  ], boneLit, EDGE, 0.5);

  /* ── ③ 骨盆（照抄：±2.2，下沿 -5.8） ──────────────────────────
   *
   * ⚠️ 标准人体在这里填的是 `pal.mid`（**阵营腰布**），不是骨色。
   * 第一版我填成骨白，读起来是"穿了一条白短裤"，把腿从身上切断了。
   * 这个包没有阵营腰布，所以填**中间调的骨**，再压一道下沿的暗边。
   */
  poly(ctx, [[-2.2, SK.hip - 0.8], [2.1, SK.hip - 0.7],
    [2.35, SK.pelvisBot], [-2.25, SK.pelvisBot - 0.2]], bone, EDGE, 0.48);
  /* 骨盆左半亮一档（光源在左上） */
  poly(ctx, [[-2.0, SK.hip - 0.6], [0.1, SK.hip - 0.6],
    [0.0, SK.pelvisBot - 0.2], [-2.05, SK.pelvisBot - 0.3]], boneLit);
  /* 一道下沿暗边，让骨盆有厚度（不是一块贴片） */
  poly(ctx, [[-2.25, SK.pelvisBot - 0.45], [2.35, SK.pelvisBot - 0.25],
    [2.35, SK.pelvisBot], [-2.25, SK.pelvisBot - 0.2]], boneDark);

  /* ── ④ 脊柱：胯 → 肩（照抄：一条实心竖骨，往前倾一点） ────────── */
  const lean = 0.5;
  poly(ctx, [
    [-0.5, SK.hip - 0.6], [0.5, SK.hip - 0.6],
    [lean + 0.55, SK.chest], [lean - 0.55, SK.chest],
  ], boneDark, EDGE, 0.5);
  /* 脊柱上的节：三个小方块，读"一节一节的" */
  for (let i = 0; i < 3; i += 1) {
    const t = i / 2;
    const y = SK.hip - 1.8 - t * 4.6;
    const x = lean * t;
    ctx.fillStyle = grime;
    ctx.fillRect(x - 0.36, y, 0.72, 0.48);
  }

  /* ── ⑤ 胸腔：**一整块亮骨 + 两道横缝** ──────────────────────
   *
   * ⚠️ 这一处照抄标准人体（`drawSkeletonWarrior` 第 693~695 行）：
   *     一块 `boneLit` 的梯形（±2.2，上沿 -14.8、下沿 -10.2）
   *     + 两道 `edgeSoft` 的细横线当肋缝
   *
   * 第一版画的是"三条白杠"浮在暗底上，读起来是夹板/绷带——
   * 因为**白杠之间的暗底比骨头还显眼**。正确的做法相反：
   * **骨头是实的、亮的，空隙只是缝**。
   *
   * 用户只要求"三条横杠"，这里给**三条缝**（缝才是肋骨之间的空），
   * 骨头本体是一整块，所以：一块亮骨 + 三道暗缝。
   */
  poly(ctx, [
    [-SK.ribHalf + lean, SK.chest + 0.2], [SK.ribHalf - 0.1 + lean, SK.chest + 0.3],
    [SK.ribHalf - 0.4, SK.ribBot], [-SK.ribHalf + 0.35, SK.ribBot - 0.2],
  ], boneLit, EDGE, 0.5);
  /* 三道肋缝：越往下越宽（胸腔下沿最宽） */
  for (const [y, half] of [[-13.4, 1.7], [-12.0, 1.85], [-10.9, 1.95]] as const) {
    const x = lean * ((y - SK.hip) / (SK.chest - SK.hip));
    ctx.beginPath();
    ctx.moveTo(x - half, y);
    ctx.lineTo(x + half, y);
    ctx.strokeStyle = EDGE_SOFT;
    ctx.lineWidth = 0.55;
    ctx.stroke();
  }
  /* 胸腔右半压暗（光源在左上），否则一整块白板 */
  poly(ctx, [
    [SK.ribHalf * 0.2 + lean, SK.chest + 0.25], [SK.ribHalf - 0.15 + lean, SK.chest + 0.3],
    [SK.ribHalf - 0.5, SK.ribBot], [SK.ribHalf * 0.2, SK.ribBot - 0.1],
  ], bone);

  /* ── ⑥ 锁骨 + 肩（**一高一低**，歪） ─────────────────────────── */
  poly(ctx, [
    [-2.4 + lean, SK.chest + 0.5], [2.5 + lean, SK.chest - 0.7],
    [2.4 + lean, SK.chest + 0.1], [-2.3 + lean, SK.chest + 1.2],
  ], boneLit, EDGE, 0.48);
  /* 肩关节：两个圆疙瘩 */
  ctx.beginPath(); ctx.arc(-2.5 + lean, SK.chest + 0.8, 0.82, 0, Math.PI * 2);
  ctx.fillStyle = boneDark; ctx.fill();
  ctx.strokeStyle = EDGE; ctx.lineWidth = 0.48; ctx.stroke();
  ctx.beginPath(); ctx.arc(2.5 + lean, SK.chest - 0.3, 0.82, 0, Math.PI * 2);
  ctx.fillStyle = bone; ctx.fill();
  ctx.strokeStyle = EDGE; ctx.lineWidth = 0.48; ctx.stroke();

  /* ── ⑦ 左臂：垂着（照抄骷髅兵的骨臂，两截细骨） ──────────────── */
  poly(ctx, [
    [-2.6 + lean, SK.chest + 1.4], [-1.95 + lean, SK.chest + 1.85],
    [-2.3, SK.chest + 5.6], [-2.95, SK.chest + 5.35],
  ], bone, EDGE, 0.45);
  poly(ctx, [
    [-2.95, SK.chest + 5.35], [-2.3, SK.chest + 5.6],
    [-2.85, SK.chest + 9.0], [-3.5, SK.chest + 8.8],
  ], boneDark, EDGE, 0.45);

  /* ── ⑧ 右臂：伸出去抓（进攻姿态，也是和修士"垂手"最大的差别）──── */
  poly(ctx, [
    [2.5 + lean, SK.chest - 0.3], [3.05 + lean, SK.chest + 0.35],
    [5.1, SK.chest + 2.5], [4.45, SK.chest + 3.05],
  ], bone, EDGE, 0.48);
  poly(ctx, [
    [4.45, SK.chest + 3.05], [5.1, SK.chest + 2.5],
    [6.4, SK.chest + 2.15], [6.15, SK.chest + 2.95],
  ], bone, EDGE, 0.48);
  /* 爪：三根骨，散开（不是手掌）。**长度别超过 2.0**，长了像三根筷子。 */
  const clawX = 6.3, clawY = SK.chest + 2.5;
  for (const [dx, dy, len] of [[0.45, -1.05, 1.55], [1.0, -0.05, 1.85], [0.6, 0.9, 1.55]] as const) {
    poly(ctx, [
      [clawX + dx - 0.22, clawY + dy - 0.22],
      [clawX + dx + 0.22, clawY + dy + 0.22],
      [clawX + dx * 1.3 + len * 0.42, clawY + dy * 1.3],
    ], boneLit, EDGE_SOFT, 0.38);
  }

  /* ── ⑨ 头骨（照抄骷髅兵：高 3.4、半宽 1.8） ──────────────────
   * 六边形颅骨 + 两个黑眼窝 + 齿颌。**没有皮肤暗面、没有嘴型**——
   * 骨头上不该有"脸色"。 */
  const hx = lean * 1.1;
  const hy = SK.headY;
  /* 颈骨：一小节，比修士的脖子细 */
  poly(ctx, [[hx - 0.48, hy + 1.55], [hx + 0.48, hy + 1.55],
    [hx + 0.6, SK.chest + 0.4], [hx - 0.6, SK.chest + 0.4]], boneDark, EDGE, 0.42);
  /* 颅骨 */
  poly(ctx, [
    [hx - 1.75, hy - 1.5], [hx + 1.55, hy - 1.5], [hx + 1.85, hy + 0.3],
    [hx + 1.1, hy + 1.9], [hx - 1.0, hy + 1.9], [hx - 1.8, hy + 0.4],
  ], boneLit, EDGE, 0.52);
  /* 右侧暗面（光源左上） */
  poly(ctx, [[hx + 0.42, hy - 1.32], [hx + 1.45, hy - 1.32],
    [hx + 1.75, hy + 0.3], [hx + 1.05, hy + 1.75], [hx + 0.46, hy + 1.75]],
    bone, EDGE_SOFT, 0.32);
  /* 两个眼窝：**实心黑块**（照抄骷髅兵的 0.85×0.75 黑方块，比圆更好读） */
  ctx.fillStyle = '#0a0806';
  ctx.fillRect(hx - 0.92, hy - 0.5, 0.85, 0.78);
  ctx.fillRect(hx + 0.38, hy - 0.5, 0.85, 0.78);
  /* 齿颌：四道短竖线（横缝会读成"闭着嘴的人"） */
  ctx.strokeStyle = EDGE_SOFT;
  ctx.lineWidth = 0.38;
  for (const dx of [-0.55, -0.1, 0.35, 0.8]) {
    ctx.beginPath();
    ctx.moveTo(hx + dx, hy + 1.25);
    ctx.lineTo(hx + dx, hy + 1.85);
    ctx.stroke();
  }

  /* ── ⑩ 最后：骨缝里一点脏绿的光（只点两处） ──────────────────
   * 这是"被驱动"的唯一表达：骨头之间有东西在动。
   * 多了就变成荧光骷髅，所以只有胸口和骨盆中间两处。 */
  ctx.fillStyle = 'rgba(154,168,96,0.40)';
  ctx.beginPath(); ctx.arc(lean * 0.5, SK.chest + 2.4, 0.82, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(138,122,58,0.28)';
  ctx.beginPath(); ctx.arc(-0.2, SK.hip - 1.2, 0.62, 0, Math.PI * 2); ctx.fill();

  ctx.restore();
}
