/**
 * 收容扩展 · 恐怖老人（`horror-elder`）美术草案（2026-12-17）。
 *
 * ── 参照的“标准人形”约定（`angled-units-era1.ts` / `angled-units-era1-parts.ts`）─
 *   · 原点 (0,0) = 双脚站立中心，y 向上为负；人总高约 21px（头顶 ≈ -19，脚底 = 0）；
 *   · **受光方向是西北**（左上亮、右下暗）：每个块面都画「受光面（左上）+ 背光面（右下）」；
 *   · 脚下投影必须第一个画，方向朝东南（右下）；
 *   · 朝右画（朝左由 paintAngledUnit 的 scale(facing,1) 镜像）；
 *   · 阵营色只走布条/披挂，不把整件衣服染阵营色。
 *
 * ── 形象：高度腐烂的老年人 ────────────────────────────────────────
 *   · **佝偻**：上身前倾（lean 大）、脖子前探、背驼；
 *   · **瘦骨嶙峋**：肩窄、胸腔塌陷、肋骨隐约可见，四肢细；
 *   · **腐肉色**：皮肤是灰绿/尸蜡黄（不是活人的肉色），大片暗斑；
 *   · **烂到露骨**：左臂小臂/右手背露骨、脸颊有洞（眼窝深陷、一片黑）；
 *   · **破旧衣衫**：灰褐破布披挂（一路拖到地上，像裹尸布），边缘撕裂；
 *   · **眼部**：深陷的黑眼眶 + 一点浑浊的幽光（“看着就不对”）；
 *   · **手**：枯枝一样的手指（长指甲）。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { getMat, poly, strokeSeg } from '../angled-units-era1.ts';

/** 标准人形的关键高度（和 era1 一致） */
const Y = {
  foot: 0.0,
  knee: -2.6,
  hip: -7.8,
  waist: -9.4,
  hem: -9.8,
  chest: -15.4,
  shoulder: -15.5,
  head: -17.9,
} as const;

/** 腐烂色板：尸蜡黄 + 灰绿腐肉 + 暗红伤口 + 骨白 */
const ROT = {
  skinLit: '#a9a570',      // 尸蜡黄（受光）
  skinMid: '#83855a',      // 中调灰绿
  skinShade: '#5c6240',    // 背光（右下）
  skinDeep: '#3e4527',     // 最暗（凹陷/眼窝）
  spot: '#6d5a3a',         // 尸斑/腐斑
  wound: '#6e3a2c',        // 伤口暗红
  woundDeep: '#4a241c',
  bone: '#d8d0b0',         // 骨白（露出的骨/牙）
  boneShade: '#a89f7e',
  eye: '#c9d67a',          // 眼窝里一点浊光
  clothLit: '#9a9382',     // 破布（受光）
  clothMid: '#7c7666',
  clothShade: '#5a5548',
  clothDeep: '#3f3b32',
  edge: 'rgba(30, 26, 20, 0.78)',
  edgeSoft: 'rgba(40, 36, 28, 0.5)',
} as const;

function shadow(ctx: CanvasRenderingContext2D): void {
  // 朝东南的椭圆投影（和标准人形一致）
  ctx.save();
  ctx.fillStyle = 'rgba(30, 26, 18, 0.30)';
  ctx.beginPath();
  ctx.ellipse(1.8, 0.6, 4.6, 1.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 双腿：佝偻驼背的老人，腿瘦、微屈、一脚前一脚后。
 * 复用“受光/背光两面”的块面法（和 drawHumanLegs 同构，但更瘦、更弯）。
 */
function legs(ctx: CanvasRenderingContext2D): void {
  // 后腿（受光少 → 背光色）
  poly(ctx, [[-2.0, -7.6], [-0.4, -7.6], [-0.9, -2.8], [-2.4, -2.9]], ROT.skinShade, ROT.edge, 0.55);
  poly(ctx, [[-2.4, -2.9], [-0.9, -2.8], [-1.1, -0.3], [-2.8, -0.4]], ROT.clothShade, ROT.edge, 0.5);
  poly(ctx, [[-2.9, -0.5], [-0.8, -0.4], [-0.6, 0.4], [-3.0, 0.3]], ROT.clothDeep);
  // 前腿
  poly(ctx, [[0.0, -7.5], [1.8, -7.5], [2.1, -2.4], [0.5, -2.5]], ROT.skinLit, ROT.edge, 0.55);
  poly(ctx, [[0.5, -2.5], [2.1, -2.4], [2.4, 0.2], [0.6, 0.2]], ROT.clothMid, ROT.edge, 0.5);
  poly(ctx, [[0.6, -0.2], [3.0, -0.1], [3.1, 0.6], [0.6, 0.6]], ROT.clothDeep);
  // 膝盖骨的一点点亮
  poly(ctx, [[0.9, -2.7], [1.9, -2.6], [1.9, -2.1], [0.9, -2.2]], ROT.bone, undefined, 0);
  // 破损——小腿上的腐斑
  poly(ctx, [[1.3, -4.2], [1.9, -4.0], [1.8, -3.4], [1.2, -3.5]], ROT.spot, undefined, 0);
}

/** 极瘦的躯干：驼背前倾、肋骨隐约、塌胸，外披一件破布。 */
function torso(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }): void {
  const lean = 0.9; // 佝偻、上身前倾

  // 破布披肩（从肩垂到膝，像裹尸布）—— 先画破布大形（在后面/外层）
  poly(ctx, [[-2.9 + lean * 0.7, -15.6], [2.6 + lean * 0.7, -15.2], [2.9, -8.0], [-2.7, -8.2]], ROT.clothMid, ROT.edge, 0.7);
  // 破布受光面（西北）
  poly(ctx, [[-2.7 + lean * 0.7, -15.4], [0.3 + lean * 0.7, -15.3], [0.1, -8.4], [-2.5, -8.5]], ROT.clothLit);
  // 破布背光面（东南）
  poly(ctx, [[0.9 + lean * 0.7, -15.1], [2.4 + lean * 0.7, -15.0], [2.7, -8.2], [1.0, -8.3]], ROT.clothShade);
  // 下摆撕裂缺口（撕布）
  poly(ctx, [[-2.7, -8.2], [-1.6, -6.8], [-0.8, -8.3], [0.4, -6.6], [1.4, -8.2], [2.9, -8.0], [2.6, -6.0], [-2.8, -6.4]], ROT.clothShade, ROT.edge, 0.55);
  // 破布上的暗污
  poly(ctx, [[-1.6, -11.2], [-0.6, -11.0], [-0.5, -9.8], [-1.7, -9.9]], ROT.clothDeep, undefined, 0);

  // 上身：瘦骨、肋骨（整块胸腔，收腰——肩宽腰窄）
  poly(ctx, [[-2.2 + lean, -15.2], [1.9 + lean, -15.0], [1.6, -11.6], [1.8, -9.8], [-1.8, -9.8], [-1.5, -11.8]], ROT.skinMid, ROT.edge, 0.68);
  // 受光面（西北）
  poly(ctx, [[-2.0 + lean, -15.0], [0.2 + lean, -14.9], [0.1, -11.8], [-0.1, -10.0], [-1.8, -10.0], [-1.5, -11.9]], ROT.skinLit);
  // 背光面（右下）
  poly(ctx, [[0.8 + lean, -14.8], [1.7 + lean, -14.8], [1.5, -11.8], [1.7, -10.0], [0.9, -10.0]], ROT.skinShade);
  // 肋骨：两三道弧线（用暗线画）
  strokeSeg(ctx, -1.3 + lean, -14.0, -0.2, -13.6, ROT.skinDeep, 0.32);
  strokeSeg(ctx, -1.2 + lean, -12.9, -0.1, -12.5, ROT.skinDeep, 0.32);
  strokeSeg(ctx, -1.0 + lean, -11.8, 0.0, -11.4, ROT.skinDeep, 0.32);
  // 塌陷的胸口：一块深色凹陷
  poly(ctx, [[-0.6 + lean, -13.4], [0.3 + lean, -13.2], [0.2, -11.9], [-0.5, -12.0]], ROT.skinDeep, undefined, 0);
  // 破布披肩的一角搭在左肩（受光）
  poly(ctx, [[-2.6 + lean, -15.4], [-1.2 + lean, -15.3], [-1.0 + lean, -13.6], [-2.4 + lean, -13.2]], ROT.clothLit, ROT.edge, 0.45);
  // 腰间破绳/裹带
  poly(ctx, [[-2.2, -10.0], [2.0, -9.8], [2.0, -9.2], [-2.2, -9.4]], ROT.clothDeep, ROT.edge, 0.4);
  void pal;
}

/**
 * 头：老人头骨——秃顶、深陷黑眼窝、瘪嘴、脸颊有洞、皮肤尸蜡黄。
 * 画法沿用 drawHumanFace 的块面（头 + 脖子 + 背光面），再叠老人的特征。
 */
function head(ctx: CanvasRenderingContext2D): void {
  const hx = 1.0; // 前倾 → 头前探
  const hy = Y.head;

  // 脖子（连到锁骨）
  poly(ctx, [[hx - 0.8, hy + 2.0], [hx + 0.9, hy + 2.0], [hx + 1.0, hy + 3.3], [hx - 0.9, hy + 3.3]], ROT.skinShade, ROT.edge, 0.5);

  // 头颅（秃顶、后脑大——老人颅骨）
  poly(ctx, [
    [hx - 1.6, hy - 1.3], [hx + 1.5, hy - 1.3], [hx + 1.7, hy + 0.5],
    [hx + 0.9, hy + 2.1], [hx - 1.1, hy + 2.1], [hx - 1.7, hy + 0.6],
  ], ROT.skinLit, ROT.edge, 0.6);
  // 背光面（东/右下）
  poly(ctx, [[hx + 0.2, hy - 1.1], [hx + 1.4, hy - 1.1], [hx + 1.5, hy + 0.5], [hx + 0.8, hy + 1.9], [hx + 0.1, hy + 1.9]], ROT.skinShade);
  // 头顶秃了（高光秃斑）+ 稀疏白毛边
  poly(ctx, [[hx - 1.2, hy - 1.2], [hx + 0.4, hy - 1.4], [hx + 0.6, hy - 0.6], [hx - 1.0, hy - 0.6]], ROT.skinMid, undefined, 0);
  poly(ctx, [[hx - 1.7, hy - 0.9], [hx - 1.2, hy - 1.3], [hx - 0.8, hy - 0.8], [hx - 1.5, hy - 0.4]], ROT.boneShade, undefined, 0);
  poly(ctx, [[hx + 1.2, hy - 1.2], [hx + 1.7, hy - 0.7], [hx + 1.4, hy - 0.2], [hx + 1.0, hy - 0.7]], ROT.clothLit, undefined, 0);

  // 眼窝（深陷、一片黑）+ 一点浊光
  poly(ctx, [[hx - 0.9, hy - 0.2], [hx - 0.1, hy - 0.3], [hx - 0.1, hy + 0.5], [hx - 0.9, hy + 0.5]], ROT.skinDeep, undefined, 0);
  poly(ctx, [[hx + 0.2, hy - 0.3], [hx + 1.1, hy - 0.2], [hx + 1.0, hy + 0.5], [hx + 0.2, hy + 0.5]], ROT.skinDeep, undefined, 0);
  // 眼窝里的浑浊幽光（一点就够）
  ctx.fillStyle = ROT.eye;
  ctx.beginPath();
  ctx.arc(hx - 0.5, hy + 0.12, 0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(hx + 0.65, hy + 0.1, 0.3, 0, Math.PI * 2);
  ctx.fill();

  // 瘪嘴（一条深缝）+ 露牙
  poly(ctx, [[hx - 0.3, hy + 1.2], [hx + 0.6, hy + 1.2], [hx + 0.6, hy + 1.7], [hx - 0.3, hy + 1.6]], ROT.skinDeep, undefined, 0);
  strokeSeg(ctx, hx - 0.3, hy + 1.45, hx + 0.6, hy + 1.45, ROT.bone, 0.35);

  // 脸颊破洞（右颊，腐穿）
  poly(ctx, [[hx + 0.7, hy + 0.8], [hx + 1.3, hy + 0.9], [hx + 1.2, hy + 1.6], [hx + 0.7, hy + 1.5]], ROT.wound, ROT.edge, 0.35);
  // 额头的尸斑
  poly(ctx, [[hx - 1.4, hy - 0.5], [hx - 0.8, hy - 0.7], [hx - 0.7, hy - 0.2], [hx - 1.3, hy - 0.1]], ROT.spot, undefined, 0);
}

/** 一条枯瘦的手臂（前臂露骨）。 */
function armTo(ctx: CanvasRenderingContext2D, sx: number, sy: number, tx: number, ty: number, shade = false, bone = false): void {
  const skin = shade ? ROT.skinShade : ROT.skinLit;
  const wx = (sx + tx) / 2 + (ty > sy ? 0.5 : -0.3);
  const wy = (sy + ty) / 2;
  // 上臂（瘦）
  poly(ctx, [[sx, sy], [sx + 1.2, sy + 0.4], [wx + 0.3, wy + 0.3], [wx - 0.6, wy - 0.5]], skin, ROT.edge, 0.5);
  // 前臂（更细）
  poly(ctx, [[wx - 0.5, wy - 0.5], [wx + 0.5, wy + 0.2], [tx + 0.2, ty + 0.4], [tx - 0.7, ty - 0.5]], skin, ROT.edge, 0.48);
  if (bone) {
    // 露骨的前臂：骨白 + 暗（骨节）
    poly(ctx, [[wx - 0.2, wy - 0.4], [wx + 0.4, wy + 0.1], [tx + 0.1, ty + 0.3], [tx - 0.6, ty - 0.4]], ROT.bone);
    strokeSeg(ctx, wx, wy - 0.1, tx - 0.2, ty - 0.1, ROT.boneShade, 0.3);
  }
}

/** 枯手：几根细长的手指（骨节） */
function claw(ctx: CanvasRenderingContext2D, x: number, y: number, angle = 0, r = 0.9): void {
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  ctx.fillStyle = ROT.skinLit;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = ROT.boneShade;
  ctx.lineWidth = 0.42;
  for (let i = -1; i <= 1; i++) {
    const px = -sa * i * r * 0.8;
    const py = ca * i * r * 0.8;
    ctx.beginPath();
    ctx.moveTo(x + px * 0.5, y + py * 0.5);
    ctx.lineTo(x + px * 1.9 + ca * 1.2, y + py * 1.9 + sa * 1.2);
    ctx.stroke();
  }
}

/**
 * 恐怖老人 —— 高度腐烂的老年人。
 * 佝偻驼背、裹尸布、骷髅脸、眼窝黑、前臂露骨、枯爪。
 */
export function paintHorrorElder(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getMat(opts.dim === true);
  const pal = { mid: ROT.clothMid, lit: ROT.clothLit, shade: ROT.clothShade };
  void m;

  ctx.save();
  ctx.scale(opts.facing, 1);

  shadow(ctx);
  legs(ctx);
  torso(ctx, pal);
  head(ctx);

  // 左臂（背光侧）：垂着，前臂露骨
  armTo(ctx, 1.6, -14.6, 4.6, -9.4, true, true);
  claw(ctx, 4.9, -9.0, 0.4, 0.85);

  // 右臂（受光侧）：抬起一点、枯爪前伸
  armTo(ctx, 3.2, -14.4, 6.4, -11.6, false);
  claw(ctx, 6.8, -11.2, -0.2, 0.9);

  // 破布的最下摆（拖在脚边）
  poly(ctx, [[-2.7, -8.0], [-1.4, -6.4], [-0.4, -8.0], [0.8, -6.2], [2.9, -8.0], [2.6, -5.6], [-2.8, -6.0]], ROT.clothMid, ROT.edge, 0.5);
  // 脚边的碎布条
  poly(ctx, [[-2.8, -6.0], [-3.4, -5.0], [-2.6, -5.2], [-2.4, -5.9]], ROT.clothShade);

  ctx.restore();
}
