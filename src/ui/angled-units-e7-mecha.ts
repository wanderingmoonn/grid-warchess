/**
 * 时代 7 装甲时代（E7）三台主力机甲：「先满甲、再做减法（HWS 套壳理念）」× 6 大槽位高精度微缩渲染器。
 *
 * 美术标杆（对标审定概念稿 + 重装牛/标准牛式套壳加减法 + 军模微缩涂装质感）：
 * 1. 彻底原创去高达化：零 V 字天线、零人形口罩双目、零 Q 版大头；
 *    严格执行 **3.9~4.3 头身硬核军工微缩比例**，微侧 3/4 英雄突进站姿，臂与躯干留出真实机械负空间。
 * 2. 军模涂装级体量感：
 *    - 放弃扁平单色粗黑边，改用 **0.32~0.42px 模型级暗橄榄轮廓线 + 0.20px 细刻线**；
 *    - 关键装甲大面采用 **西北主光 → 东南深影双色线性渐变 + 金属斜棱高光线**，做出真实铸造斜角体积；
 * 3. HWS 级「满甲套壳 vs 轻装素体」巨变差分（隼 / 砧 / 炉三机拉满）：
 *    - **裸机（无 `plate`）**：保留 65% 精干流线基础装甲壳、清晰机械关节与收腰轮廓，单看裸机就是帅气的制式轻装机；
 *    - **穿外甲（有 `plate`）**：专属四位一体 HWS 扣壳套件同步包裹——**前探斜面大胸罩 + 外扩双层重肩甲 + 分块防爆围裙甲 + 粗壮外覆重护胫/膝盾**，轮廓体量与气势一眼跃升！
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import { splitFrameModules, type MountedModule, type SplitModules } from './angled-units-armor-modules.ts';

interface E7Pal {
  /** 军工哑光橄榄绿五阶体量色（精准对齐概念稿：冷暖克制、耐看高级） */
  hi: string;
  topLit: string;
  lit: string;
  mid: string;
  shade: string;
  deep: string;
  /** 深钛内构与武器枪钢 */
  steelHi: string;
  gunLit: string;
  gunMid: string;
  gunDark: string;
  gunDeep: string;
  /** 工业警示黄黑 */
  warnLit: string;
  warnMid: string;
  warnShade: string;
  /** 光电与能量点睛 */
  cyan: string;
  cyanCore: string;
  cyanSoft: string;
  flameLit: string;
  flameMid: string;
  jam: string;
  dead: string;
  /** 精细军模轮廓与刻线 */
  edge: string;
  seam: string;
  bevelHi: string;
}

function getE7Pal(dim: boolean): E7Pal {
  return {
    hi: dim ? '#9ea596' : '#b2bf9f',
    topLit: dim ? '#8c9485' : '#96a584',
    lit: dim ? '#778071' : '#7d8c6b',
    mid: dim ? '#5e6659' : '#616f53',
    shade: dim ? '#454c42' : '#45513c',
    deep: dim ? '#2e332c' : '#2c3527',
    steelHi: dim ? '#a6adb2' : '#bcc6cc',
    gunLit: dim ? '#626a70' : '#657078',
    gunMid: dim ? '#434a4f' : '#424b52',
    gunDark: dim ? '#2b3034' : '#272d32',
    gunDeep: dim ? '#1c1f22' : '#181c20',
    warnLit: dim ? '#c2ac70' : '#ecc14e',
    warnMid: dim ? '#9e8850' : '#cb962c',
    warnShade: dim ? '#6d5e37' : '#855c17',
    cyan: dim ? '#7fa9b2' : '#4ce6ff',
    cyanCore: dim ? '#cfe5ea' : '#d8fbff',
    cyanSoft: dim ? 'rgba(110, 155, 165, 0.20)' : 'rgba(76, 230, 255, 0.28)',
    flameLit: dim ? '#c49d72' : '#ffe074',
    flameMid: dim ? '#9b6446' : '#eb6b24',
    jam: dim ? '#8f7ea0' : '#b478f5',
    dead: '#2f383d',
    edge: dim ? 'rgba(28, 32, 26, 0.62)' : 'rgba(20, 25, 19, 0.78)',
    seam: dim ? 'rgba(28, 32, 26, 0.34)' : 'rgba(20, 25, 19, 0.44)',
    bevelHi: dim ? 'rgba(218, 226, 210, 0.24)' : 'rgba(235, 244, 222, 0.48)',
  };
}

type Pt = readonly [number, number];

function tracePts(ctx: CanvasRenderingContext2D, pts: ReadonlyArray<Pt>): void {
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]![0], pts[i]![1]);
  ctx.closePath();
}

function poly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<Pt>,
  fill: string | CanvasGradient,
  stroke?: string,
  lw = 0.36,
): void {
  tracePts(ctx, pts);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

/** 方向渐变斜角装甲板（西北受光 → 东南暗影，一眼呈现微缩模型立体体积！） */
function plateGrad(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<Pt>,
  c0: string,
  c1: string,
  stroke?: string,
  lw = 0.36,
): void {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const g = ctx.createLinearGradient(minX, minY, maxX, maxY);
  g.addColorStop(0, c0);
  g.addColorStop(1, c1);
  poly(ctx, pts, g, stroke, lw);
}

function seg(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  width: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.stroke();
}

function jointDisc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, p: E7Pal): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = p.gunDark;
  ctx.fill();
  ctx.strokeStyle = p.edge;
  ctx.lineWidth = 0.32;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x - r * 0.2, y - r * 0.2, r * 0.48, 0, Math.PI * 2);
  ctx.fillStyle = p.gunLit;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.22, 0, Math.PI * 2);
  ctx.fillStyle = p.gunDeep;
  ctx.fill();
}

function rivet(ctx: CanvasRenderingContext2D, x: number, y: number, p: E7Pal): void {
  ctx.fillStyle = p.seam;
  ctx.beginPath();
  ctx.arc(x, y, 0.28, 0, Math.PI * 2);
  ctx.fill();
}

function drawHazardBand(ctx: CanvasRenderingContext2D, pts: ReadonlyArray<Pt>, p: E7Pal, step = 1.65): void {
  ctx.save();
  tracePts(ctx, pts);
  ctx.fillStyle = p.warnLit;
  ctx.fill();
  ctx.clip();
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  ctx.strokeStyle = p.gunDark;
  ctx.lineWidth = step * 0.46;
  for (let x = minX - (maxY - minY); x <= maxX + (maxY - minY); x += step) {
    ctx.beginPath();
    ctx.moveTo(x, maxY + 1);
    ctx.lineTo(x + (maxY - minY) * 0.72, minY - 1);
    ctx.stroke();
  }
  ctx.restore();
  tracePts(ctx, pts);
  ctx.strokeStyle = p.edge;
  ctx.lineWidth = 0.28;
  ctx.stroke();
}

function groundShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  airborne: boolean,
): void {
  const g = ctx.createRadialGradient(cx, cy + (airborne ? 2.2 : 0.4), rx * 0.15, cx, cy + (airborne ? 2.2 : 0.4), rx);
  g.addColorStop(0, airborne ? 'rgba(18, 24, 28, 0.22)' : 'rgba(18, 22, 16, 0.36)');
  g.addColorStop(1, 'rgba(18, 22, 16, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, cy + (airborne ? 2.2 : 0.4), rx, ry, 0.06, 0, Math.PI * 2);
  ctx.fill();
}

function strideOf(opts: AngledUnitPaintOpts): {
  swing: number;
  bob: number;
  recoil: number;
  windup: number;
  phase: number;
  breathY: number;
  marchLean: number;
  flameBoost: number;
  liveAnim: boolean;
} {
  const marchPhase = opts.march?.front.phase ?? 0;
  const weight = opts.march?.front.weight ?? 0;
  const swing = Math.sin(marchPhase) * weight;
  const bob = opts.march ? Math.abs(Math.cos(marchPhase)) * weight * -0.95 : 0;
  const recoil = opts.pose?.joints?.front.strike ?? 0;
  const windup = opts.pose?.joints?.front.load ?? 0;
  const liveAnim = Boolean(opts.idle || opts.march || opts.pose);
  // 连续相位（告别 `idle.breath * 6.283` 的来回折返抖动！）
  const phase = opts.idle ? opts.idle.wheel * 2.4 : opts.march ? marchPhase * 1.2 : 0;
  const breathY = opts.idle && !opts.march ? opts.idle.breath * 0.42 : 0;
  const marchLean = weight * 0.055 + (opts.pose?.joints?.front.lean ?? 0) * 0.35;
  const flameBoost = liveAnim ? 0.92 + 0.16 * Math.sin(phase * 3.8) + weight * 0.35 + recoil * 0.32 : 1;
  return { swing, bob, recoil, windup, phase, breathY, marchLean, flameBoost, liveAnim };
}

/* ============================================================================
 * 精细军工主武器 / 左臂副武器与重盾 / 推进背包 / 外加装备绘制库
 * ============================================================================ */

/** 主武器（原点 = 右手握把位，沿斜右下方 28°~32° 霸气前指，彻底避开躯干遮挡） */
function drawMainWeapon(
  ctx: CanvasRenderingContext2D,
  mod: MountedModule,
  p: E7Pal,
  pal: TeamClothPalette,
  scale = 1,
): void {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.rotate(0.46); // 斜前下方突进持枪角（复刻概念稿最具张力的枪线！）
  const live = !mod.offline;

  switch (mod.id) {
    case 'autocannon': {
      // 多管重型加特林转管机炮（下挂大弹鼓 + 军绿机匣护壳 + 4 管镂空加特林）
      // 下挂双室圆弹鼓
      ctx.fillStyle = p.gunMid;
      ctx.strokeStyle = p.edge;
      ctx.lineWidth = 0.36;
      ctx.beginPath();
      ctx.ellipse(-1.4, 2.3, 2.4, 1.9, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-1.1, 2.2, 1.15, 0.9, 0.1, 0, Math.PI * 2);
      ctx.fillStyle = p.gunDark;
      ctx.fill();
      // 主机匣
      plateGrad(ctx, [[-4.8, -1.7], [3.6, -1.7], [4.2, 0.9], [-5.2, 1.1]], p.gunLit, p.gunDark, p.edge, 0.36);
      plateGrad(ctx, [[-3.4, -1.4], [2.2, -1.4], [2.4, -0.1], [-3.6, -0.1]], p.lit, p.shade, p.seam, 0.24);
      poly(ctx, [[-1.6, -1.2], [0.5, -1.2], [0.4, -0.4], [-1.7, -0.4]], pal.mid);
      // 顶部提把护弓
      seg(ctx, -3.2, -2.2, 1.4, -2.2, p.gunMid, 0.55);
      // 四根精密并列旋转枪管 + 2 道枪管箍环 + 多孔加特林枪口
      for (const dy of [-0.75, -0.22, 0.32, 0.85]) {
        seg(ctx, 3.8, dy, 12.6, dy, p.gunDark, 0.65);
        seg(ctx, 4.0, dy - 0.14, 12.3, dy - 0.14, p.steelHi, 0.22);
      }
      poly(ctx, [[6.4, -1.1], [7.4, -1.1], [7.4, 1.2], [6.4, 1.2]], p.gunLit, p.edge, 0.3);
      poly(ctx, [[10.8, -1.25], [13.2, -1.25], [13.2, 1.35], [10.8, 1.35]], p.gunDark, p.edge, 0.34);
      seg(ctx, 11.4, -0.6, 12.6, -0.6, p.steelHi, 0.24);
      seg(ctx, 11.4, 0.5, 12.6, 0.5, p.steelHi, 0.24);
      break;
    }

    case 'antitank': {
      // 重型反装甲滑膛主炮 + 紧凑弯曲金属供弹链 + 穿孔制退器（精准复刻「砧」概念稿！）
      ctx.strokeStyle = p.gunDark;
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.moveTo(-4.4, -0.4);
      ctx.quadraticCurveTo(-5.8, 2.2, -1.6, 1.9);
      ctx.stroke();
      ctx.strokeStyle = p.warnMid;
      ctx.lineWidth = 0.56;
      ctx.setLineDash([0.65, 0.55]);
      ctx.beginPath();
      ctx.moveTo(-4.4, -0.4);
      ctx.quadraticCurveTo(-5.8, 2.2, -1.6, 1.9);
      ctx.stroke();
      ctx.setLineDash([]);

      // 长机匣与军绿防盾套
      plateGrad(ctx, [[-5.6, -2.0], [4.2, -1.8], [4.0, 1.4], [-6.0, 1.4]], p.gunLit, p.gunDark, p.edge, 0.38);
      plateGrad(ctx, [[-4.4, -1.8], [2.4, -1.6], [2.2, 0.0], [-4.8, 0.0]], p.topLit, p.shade, p.seam, 0.25);
      // 顶置青蓝光学火控瞄准镜
      poly(ctx, [[-1.4, -2.6], [1.2, -2.6], [1.4, -1.7], [-1.4, -1.7]], p.gunDark, p.edge, 0.28);
      if (live) poly(ctx, [[0.4, -2.4], [1.2, -2.4], [1.2, -1.9], [0.4, -1.9]], p.cyan);
      // 长身管滑膛炮管 + 下液压驻退筒
      seg(ctx, 3.6, 0.9, 9.6, 0.9, p.gunMid, 0.95);
      seg(ctx, 4.0, -0.3, 13.8, -0.3, p.gunDark, 1.9);
      seg(ctx, 4.2, -0.7, 13.4, -0.7, p.steelHi, 0.42);
      // 标志性多孔反坦克制退器
      plateGrad(ctx, [[11.8, -1.3], [15.4, -1.3], [15.4, 0.8], [11.8, 0.8]], p.gunLit, p.gunDark, p.edge, 0.34);
      ctx.fillStyle = p.gunDeep;
      for (const hx of [12.5, 13.5, 14.5]) {
        ctx.fillRect(hx, -0.7, 0.55, 0.5);
        ctx.fillRect(hx, 0.0, 0.55, 0.5);
      }
      break;
    }

    case 'twin': {
      plateGrad(ctx, [[-4.8, -2.2], [4.4, -2.0], [4.2, 1.6], [-5.2, 1.6]], p.lit, p.shade, p.edge, 0.38);
      poly(ctx, [[-2.0, -1.6], [1.6, -1.6], [1.6, -0.5], [-2.0, -0.5]], pal.mid);
      seg(ctx, 4.0, -0.9, 13.4, -0.9, p.gunDark, 1.4);
      seg(ctx, 4.0, 0.7, 13.0, 0.7, p.gunDark, 1.4);
      seg(ctx, 4.2, -1.2, 13.0, -1.2, p.steelHi, 0.32);
      seg(ctx, 4.2, 0.4, 12.6, 0.4, p.steelHi, 0.32);
      break;
    }

    case 'flamer': {
      plateGrad(ctx, [[-4.6, -1.8], [3.6, -1.6], [3.4, 1.2], [-5.0, 1.2]], p.gunLit, p.gunDark, p.edge, 0.36);
      // 双警示黄高压燃料罐
      plateGrad(ctx, [[-3.8, 1.1], [1.8, 1.1], [1.6, 3.0], [-4.0, 3.0]], p.warnLit, p.warnShade, p.edge, 0.32);
      seg(ctx, -3.4, 1.6, 1.4, 1.6, p.bevelHi, 0.25);
      // 散热孔喷火嘴 + 点火橙焰
      plateGrad(ctx, [[3.4, -1.1], [10.6, -0.9], [10.4, 1.0], [3.4, 1.0]], p.gunMid, p.gunDeep, p.edge, 0.34);
      if (live) {
        poly(ctx, [[10.4, -0.6], [13.8, 0.1], [10.4, 0.8]], p.flameMid);
        poly(ctx, [[10.5, -0.3], [12.4, 0.1], [10.5, 0.5]], p.flameLit);
      }
      break;
    }

    case 'chainsaw': {
      plateGrad(ctx, [[-4.2, -1.5], [2.4, -1.4], [2.2, 1.2], [-4.4, 1.2]], p.gunLit, p.gunDark, p.edge, 0.36);
      drawHazardBand(ctx, [[1.6, -1.5], [8.2, -1.3], [8.0, 0.2], [1.6, 0.1]], p, 1.5);
      plateGrad(ctx, [[2.0, -0.1], [13.2, 0.2], [12.0, 2.2], [1.6, 1.8]], p.steelHi, p.gunMid, p.edge, 0.36);
      seg(ctx, 2.4, 0.9, 12.2, 1.1, p.gunDeep, 0.6);
      break;
    }

    default: {
      plateGrad(ctx, [[-4.4, -1.6], [4.2, -1.4], [4.0, 1.1], [-4.6, 1.1]], p.gunLit, p.gunDark, p.edge, 0.36);
      seg(ctx, 4.0, -0.2, 13.0, -0.2, p.gunDark, 1.6);
      if (live) seg(ctx, 4.4, -0.3, 12.2, -0.3, p.cyan, 0.42);
      break;
    }
  }
  ctx.restore();
}

/** 左臂副武器 / 复合防爆重盾（原点 = 左前臂外侧硬点） */
function drawSubWeaponOrShield(
  ctx: CanvasRenderingContext2D,
  mod: MountedModule,
  p: E7Pal,
  pal: TeamClothPalette,
  scale = 1,
): void {
  ctx.save();
  ctx.scale(scale, scale);
  const live = !mod.offline;

  switch (mod.id) {
    case 'towershield': {
      // 巨型斜面复合防爆塔盾（精准还原「砧」概念稿左臂重盾：多层折面 + 观察缝 + 斜向警示纹！）
      // 盾体厚度侧边（深影面）
      poly(
        ctx,
        [[-2.2, -8.0], [2.8, -6.2], [4.8, 4.2], [2.8, 9.8], [-1.0, 8.0], [-3.2, -3.8]],
        p.deep,
        p.edge,
        0.42,
      );
      // 主正面多面复合甲盾体
      plateGrad(
        ctx,
        [[-1.3, -7.4], [2.4, -5.8], [4.2, 4.0], [2.3, 9.0], [-0.4, 7.4], [-2.2, -3.4]],
        p.topLit,
        p.shade,
        p.edge,
        0.36,
      );
      // 上段前斜折面 + 观察防弹视窗
      plateGrad(ctx, [[-1.0, -6.8], [2.1, -5.4], [3.0, -0.6], [-1.6, -2.6]], p.hi, p.lit, p.seam, 0.24);
      poly(ctx, [[-0.2, -4.6], [1.7, -3.8], [1.8, -2.5], [-0.1, -3.3]], p.gunDeep, p.edge, 0.25);
      // 标志性斜切黄黑警示带
      drawHazardBand(ctx, [[-1.7, -2.0], [3.3, 0.2], [3.7, 2.9], [-1.3, 0.7]], p, 1.55);
      // 阵营色识别条 + 下盾缘铆钉与高光
      poly(ctx, [[-0.8, 3.0], [3.4, 4.8], [3.1, 6.4], [-0.6, 4.6]], pal.lit);
      seg(ctx, -1.0, -6.8, 2.0, -5.4, p.bevelHi, 0.36);
      rivet(ctx, 2.2, 7.6, p);
      rivet(ctx, 0.2, 6.6, p);
      break;
    }

    case 'lightshield': {
      // 轻型斜切复合光电臂盾（精准还原「隼」概念稿紧凑流线前臂盾！）
      poly(ctx, [[-1.5, -5.2], [2.2, -3.6], [3.6, 3.6], [1.4, 6.6], [-1.8, 4.0], [-2.2, -2.2]], p.deep, p.edge, 0.38);
      plateGrad(ctx, [[-0.8, -4.7], [1.9, -3.2], [3.0, 3.2], [1.1, 5.8], [-1.2, 3.6], [-1.5, -1.9]], p.topLit, p.shade, p.edge, 0.32);
      poly(ctx, [[-1.0, -1.0], [2.4, 0.5], [2.6, 2.0], [-0.8, 0.5]], pal.lit);
      seg(ctx, -0.8, -4.5, 1.8, -3.1, p.bevelHi, 0.34);
      if (live) seg(ctx, 2.0, -2.6, 2.9, 2.8, p.cyan, 0.44);
      break;
    }

    case 'coax': {
      plateGrad(ctx, [[-2.0, -1.3], [3.4, 0.2], [2.8, 2.0], [-2.4, 0.6]], p.gunLit, p.gunDark, p.edge, 0.34);
      seg(ctx, 2.8, 0.8, 7.8, 2.6, p.gunDark, 1.0);
      seg(ctx, 2.6, 1.6, 7.2, 3.3, p.gunDark, 0.8);
      break;
    }

    case 'grenade': {
      plateGrad(ctx, [[-2.4, -1.6], [3.6, 0.2], [3.0, 2.8], [-2.8, 1.0]], p.lit, p.shade, p.edge, 0.36);
      ctx.fillStyle = p.gunDark;
      ctx.beginPath();
      ctx.ellipse(0.6, 1.2, 1.8, 1.4, 0.2, 0, Math.PI * 2);
      ctx.fill();
      seg(ctx, 2.6, 1.0, 7.0, 2.6, p.gunDark, 1.55);
      break;
    }

    case 'flak': {
      plateGrad(ctx, [[-2.2, -1.8], [2.4, -2.2], [2.8, 1.2], [-1.8, 1.4]], p.lit, p.shade, p.edge, 0.36);
      seg(ctx, 1.8, -1.2, 7.8, -4.8, p.gunDark, 1.1);
      seg(ctx, 2.2, 0.0, 8.2, -3.6, p.gunDark, 1.1);
      seg(ctx, 2.0, -1.4, 7.6, -4.8, p.steelHi, 0.28);
      break;
    }

    case 'maghammer': {
      // 重型液压磁力破障重锤（向外前下斜探，不遮躯干！）
      seg(ctx, -1.4, -0.8, 4.8, 4.0, p.gunMid, 1.5);
      plateGrad(ctx, [[3.2, 1.4], [7.8, 3.8], [6.0, 7.4], [1.6, 5.0]], p.gunLit, p.gunDark, p.edge, 0.38);
      drawHazardBand(ctx, [[3.5, 1.8], [7.3, 3.8], [6.5, 5.2], [2.7, 3.2]], p, 1.35);
      if (live) {
        seg(ctx, 5.8, 4.4, 4.6, 6.8, p.cyan, 0.65);
        seg(ctx, 5.6, 4.6, 4.8, 6.4, p.cyanCore, 0.25);
      }
      break;
    }

    case 'dozer': {
      plateGrad(ctx, [[-1.0, -3.2], [4.2, -1.2], [5.4, 5.6], [0.4, 4.4]], p.warnLit, p.warnShade, p.edge, 0.38);
      drawHazardBand(ctx, [[-0.4, -2.4], [3.8, -0.8], [4.4, 1.4], [0.2, -0.2]], p, 1.45);
      poly(ctx, [[4.6, 4.4], [6.4, 6.2], [0.8, 5.2], [0.4, 4.0]], p.steelHi, p.edge, 0.3);
      break;
    }

    default: {
      plateGrad(ctx, [[-2.0, -1.4], [3.2, 0.2], [2.6, 2.2], [-2.2, 0.8]], p.gunLit, p.gunDark, p.edge, 0.34);
      seg(ctx, 2.6, 1.0, 7.4, 2.6, p.gunDark, 1.2);
      break;
    }
  }
  ctx.restore();
}

/** 推进背包（背部后方绘制，大掠飞翼 / 弹鼓双喷口 / 折叠相控阵雷达塔） */
function drawPackLayer(
  ctx: CanvasRenderingContext2D,
  packs: readonly MountedModule[],
  p: E7Pal,
  pal: TeamClothPalette,
  anchorX: number,
  anchorY: number,
  frameId: 'hawk' | 'anvil' | 'forge',
  flameBoost = 1,
  animPhase = 0,
): void {
  const pack = packs[0];
  ctx.save();
  ctx.translate(anchorX, anchorY);

  if (!pack) {
    // 裸机紧凑贴背基础能源匣
    plateGrad(ctx, [[-3.8, -3.0], [1.2, -3.4], [1.4, 2.0], [-3.4, 1.8]], p.mid, p.deep, p.edge, 0.34);
    ctx.restore();
    return;
  }

  const live = !pack.offline;

  if (pack.id === 'wingpack') {
    // 「隼」大展弦比后掠喷射三角飞翼 + 外倾双翼尖小翼（纯正现代战机翼型，绝无头顶兔耳/V角错觉！）
    // 远侧右后掠喷射翼（清脆展开于右肩外侧，形成对称锐利战机翼展）
    plateGrad(ctx, [[3.2, -3.4], [15.4, -6.2], [14.2, -2.6], [3.6, -0.4]], p.lit, p.deep, p.edge, 0.36);
    plateGrad(ctx, [[12.6, -5.6], [16.8, -7.2], [15.8, -4.0], [12.4, -3.0]], p.topLit, p.shade, p.edge, 0.32);
    poly(ctx, [[7.4, -4.2], [10.8, -5.0], [10.4, -3.7], [7.0, -2.9]], pal.lit);
    if (live) seg(ctx, 5.2, -1.6, 13.8, -3.6, p.cyan, 0.44);

    // 背部中央双涵道主推进箱 + 双下倾矢量喷口
    plateGrad(ctx, [[-5.2, -4.4], [3.2, -4.6], [3.0, 2.4], [-4.8, 2.2]], p.topLit, p.shade, p.edge, 0.38);
    poly(ctx, [[-4.2, 2.2], [-1.8, 2.2], [-2.6, 4.2], [-4.8, 4.0]], p.gunDark, p.edge, 0.3);
    poly(ctx, [[-0.6, 2.2], [1.8, 2.2], [1.2, 4.2], [-1.2, 4.0]], p.gunDark, p.edge, 0.3);

    // 近侧大展弦比后掠主喷射三角翼 + 外置低矮外倾翼尖稳定小翼
    plateGrad(ctx, [[-4.4, -3.2], [-18.4, -6.6], [-16.8, -1.6], [-3.8, 0.8]], p.hi, p.mid, p.edge, 0.4);
    plateGrad(ctx, [[-14.8, -5.8], [-19.4, -8.4], [-18.0, -4.2], [-14.2, -2.6]], p.hi, p.shade, p.edge, 0.36);
    seg(ctx, -4.8, -2.8, -17.6, -6.0, p.bevelHi, 0.38);
    poly(ctx, [[-8.6, -3.4], [-13.4, -4.6], [-12.6, -2.8], [-8.0, -1.8]], pal.lit);
    if (live) {
      seg(ctx, -6.0, -0.4, -15.6, -2.6, p.cyan, 0.5);
      // 双涵道喷口高能青蓝悬停尾焰（随待机/行军推力动态脉动！）
      const fLen = 3.6 * flameBoost;
      poly(ctx, [[-4.6, 4.0], [-2.6, 4.0], [-4.2, 4.0 + fLen]], p.cyanSoft);
      poly(ctx, [[-4.1, 4.0], [-3.0, 4.0], [-3.9, 4.0 + fLen * 0.56]], p.cyan);
      poly(ctx, [[-0.8, 4.0], [1.2, 4.0], [-0.2, 4.0 + fLen * 0.89]], p.cyanSoft);
      poly(ctx, [[-0.3, 4.0], [0.7, 4.0], [0.0, 4.0 + fLen * 0.5]], p.cyan);
    }
  } else if (pack.id === 'booster' || pack.id === 'vector' || pack.id === 'sprint') {
    // 高耸背部重型矢量双推进烟囱 + 卧式金属供弹圆鼓（清晰高出「砧」满甲双肩，②→③ 剪影变化一眼可见！）
    // 右侧高耸矢量推进箱
    plateGrad(ctx, [[3.2, -10.8], [8.8, -10.2], [9.4, -2.4], [3.6, -2.6]], p.lit, p.deep, p.edge, 0.38);
    poly(ctx, [[4.6, -9.8], [7.8, -9.4], [8.0, -7.8], [4.8, -8.2]], p.gunDeep);
    if (live) seg(ctx, 5.2, -8.8, 7.4, -8.5, p.flameLit, 0.48);

    // 中央高置卧式重型弹药圆筒（高出后颈形成标志性炮兵背鼓剪影）
    plateGrad(ctx, [[-5.2, -9.4], [4.0, -9.6], [4.2, -4.8], [-5.0, -4.6]], p.gunLit, p.gunDark, p.edge, 0.38);
    seg(ctx, -4.6, -8.4, 3.4, -8.6, p.steelHi, 0.36);
    poly(ctx, [[-2.4, -8.8], [1.4, -9.0], [1.4, -7.6], [-2.4, -7.4]], pal.lit);

    // 左侧高耸外倾主矢量喷射引擎舱
    plateGrad(ctx, [[-10.4, -10.6], [-4.2, -11.4], [-3.6, -2.4], [-9.2, -2.0]], p.hi, p.shade, p.edge, 0.4);
    poly(ctx, [[-9.4, -9.6], [-5.4, -10.2], [-5.2, -8.2], [-9.2, -7.6]], p.gunDeep);
    drawHazardBand(ctx, [[-9.4, -4.8], [-4.4, -5.2], [-4.2, -3.6], [-9.2, -3.2]], p, 1.45);
    seg(ctx, -9.8, -10.4, -4.6, -11.0, p.bevelHi, 0.38);
    if (live) seg(ctx, -8.8, -8.8, -5.8, -9.2, p.flameLit, 0.52);

    // 主背匣 + 下置双大口径矢量喷口
    plateGrad(ctx, [[-6.8, -3.0], [4.4, -3.2], [4.6, 3.0], [-6.4, 2.8]], p.lit, p.shade, p.edge, 0.38);
    poly(ctx, [[-8.6, -2.0], [-5.4, -2.0], [-6.6, 1.4], [-9.6, 1.2]], p.gunDark, p.edge, 0.34);
    poly(ctx, [[4.6, -2.4], [7.8, -2.4], [8.4, 0.8], [5.2, 0.8]], p.gunDark, p.edge, 0.34);
    if (live) {
      const f1 = 4.0 * flameBoost;
      const f2 = 3.6 * flameBoost;
      poly(ctx, [[-9.2, 1.2], [-6.8, 1.4], [-8.8, 1.2 + f1]], p.flameMid);
      poly(ctx, [[-8.6, 1.3], [-7.4, 1.4], [-8.4, 1.3 + f1 * 0.62]], p.flameLit);
      poly(ctx, [[5.4, 0.8], [8.0, 0.8], [7.2, 0.8 + f2]], p.flameMid);
      poly(ctx, [[6.0, 0.8], [7.4, 0.8], [6.9, 0.8 + f2 * 0.66]], p.flameLit);
    }
  } else if (pack.id === 'radarpack' || pack.id === 'antigrav') {
    // 折叠相控阵雷达背箱 + 右侧高耸散热电容鳍塔（「炉」重工电子战标志性高耸不对称剪影）
    const hLift = frameId === 'forge' ? 1.4 : 0;
    const radarPan = animPhase ? Math.sin(animPhase * 0.85) * 0.08 : 0;
    plateGrad(ctx, [[-6.2, -4.2], [4.8, -4.8], [5.0, 3.2], [-5.8, 3.0]], p.topLit, p.shade, p.edge, 0.38);
    drawHazardBand(ctx, [[-5.2, 0.8], [3.4, 0.4], [3.4, 2.0], [-5.0, 2.2]], p, 1.55);

    // 左侧斜立八角相控阵雷达主翼板（带微幅扫描摆动！）
    seg(ctx, -3.4, -4.2, -4.8, -12.0 - hLift, p.gunLit, 1.2);
    ctx.save();
    ctx.translate(-4.8, -9.6 - hLift);
    ctx.rotate(radarPan);
    ctx.translate(4.8, 9.6 + hLift);
    plateGrad(
      ctx,
      [[-10.4, -10.8 - hLift], [-8.8, -12.2 - hLift], [-1.0, -13.6 - hLift], [0.4, -12.4 - hLift], [0.8, -8.2 - hLift], [-0.8, -6.8 - hLift], [-8.4, -5.6 - hLift], [-9.8, -6.8 - hLift]],
      p.hi,
      p.shade,
      p.edge,
      0.38,
    );
    poly(
      ctx,
      [[-9.2, -10.4 - hLift], [-1.2, -12.4 - hLift], [-0.4, -8.4 - hLift], [-8.4, -6.6 - hLift]],
      p.gunDark,
    );
    if (live) {
      seg(ctx, -8.2, -9.4 - hLift, -1.6, -11.0 - hLift, p.cyan, 0.42);
      seg(ctx, -7.8, -7.8 - hLift, -1.2, -9.4 - hLift, p.cyan, 0.42);
    }
    ctx.restore();
    // 右侧高耸双层散热电容鳍塔 + 单根垂直信号桅杆（平衡整机背部轮廓）
    plateGrad(ctx, [[1.8, -10.4 - hLift * 0.6], [6.0, -9.8 - hLift * 0.6], [6.4, -4.2], [2.0, -4.4]], p.lit, p.deep, p.edge, 0.36);
    seg(ctx, 2.6, -8.8 - hLift * 0.6, 5.4, -8.4 - hLift * 0.6, p.gunDeep, 0.5);
    seg(ctx, 2.6, -7.0 - hLift * 0.6, 5.4, -6.6 - hLift * 0.6, p.gunDeep, 0.5);
    if (live) seg(ctx, 2.8, -5.6, 5.2, -5.3, p.cyan, 0.42);
    seg(ctx, 4.4, -9.8 - hLift * 0.6, 4.8, -13.2 - hLift, p.steelHi, 0.48);
    if (live) {
      const beaconR = animPhase ? 0.68 + 0.25 * (0.5 + 0.5 * Math.sin(animPhase * 2.4)) : 0.68;
      ctx.fillStyle = p.cyan;
      ctx.beginPath();
      ctx.arc(4.8, -13.4 - hLift, beaconR, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** 外加装备（肩挂微导弹巢 / 机体两侧伴飞四旋翼微型无人机 / 背肩式黄色整备机械臂 / 战术筒） */
function drawAuxDevicesLayer(
  ctx: CanvasRenderingContext2D,
  devices: readonly MountedModule[],
  p: E7Pal,
  pal: TeamClothPalette,
  shoulderPodPt: Pt,
  armMountPt: Pt,
  idlePhase: number,
): void {
  for (let i = 0; i < devices.length; i++) {
    const dev = devices[i]!;
    const live = !dev.offline;

    if (dev.id === 'pod_missile') {
      // 高置多联装微导弹发射巢（精准对齐「砧」概念稿右/左肩高耸导弹匣 + 6 枚红弹头！）
      const [px, py] = shoulderPodPt;
      ctx.save();
      ctx.translate(px, py);
      seg(ctx, -0.6, 3.2, 0.0, 0.8, p.gunDark, 1.35);
      plateGrad(ctx, [[-3.6, -3.4], [1.6, -4.4], [3.8, -3.0], [3.8, 1.4], [-1.4, 2.4], [-3.6, 1.0]], p.topLit, p.shade, p.edge, 0.38);
      poly(ctx, [[-3.4, -3.3], [1.5, -4.2], [3.5, -2.9], [-1.3, -2.0]], p.hi);
      poly(ctx, [[-1.2, -1.8], [3.4, -2.7], [3.4, 1.1], [-1.2, 2.0]], p.gunDeep, p.edge, 0.3);
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          const mx = -0.3 + c * 1.4;
          const my = -0.7 + r * 1.42 - c * 0.28;
          ctx.fillStyle = live ? '#d94d3c' : p.gunMid;
          ctx.beginPath();
          ctx.arc(mx, my, 0.48, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    } else if (dev.id === 'dronebay' || dev.id === 'swarmpod' || dev.id === 'heavybay' || dev.id === 'swarmheavy') {
      // 机体左右上方伴飞两架微型四旋翼自律侦察无人机！（精准复刻「隼」概念稿伴飞无人机！）
      const bob1 = Math.sin(idlePhase) * 0.8;
      const bob2 = Math.cos(idlePhase + 1.2) * 0.8;
      const drones: ReadonlyArray<readonly [number, number]> = [
        [-14.6, -24.4 + bob1],
        [10.8, -26.4 + bob2],
      ];
      for (const [dx, dy] of drones) {
        ctx.save();
        ctx.translate(dx, dy);
        for (const [rx, ry] of [[-2.4, -0.7], [2.4, -0.7], [-1.7, 0.9], [1.7, 0.9]] as const) {
          ctx.beginPath();
          ctx.ellipse(rx, ry, 1.28, 0.52, 0, 0, Math.PI * 2);
          ctx.fillStyle = p.gunDark;
          ctx.fill();
          ctx.strokeStyle = p.steelHi;
          ctx.lineWidth = 0.32;
          ctx.stroke();
        }
        plateGrad(ctx, [[-1.9, -0.6], [0.4, -1.3], [2.3, -0.3], [1.5, 0.9], [-1.3, 0.7]], p.topLit, p.shade, p.edge, 0.32);
        ctx.fillStyle = live ? p.cyan : p.dead;
        ctx.beginPath();
        ctx.arc(1.1, 0.2, 0.48, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (dev.id === 'servicerig') {
      // 背肩上方探出的黄色工业液压整备机械臂（避开左右主副武器，剪影清晰利落！）
      const [fx, fy] = armMountPt;
      ctx.save();
      ctx.translate(fx, fy);
      jointDisc(ctx, 0, 0, 1.05, p);
      seg(ctx, 0, 0, 2.8, -4.4, p.warnMid, 1.3);
      jointDisc(ctx, 2.8, -4.4, 0.9, p);
      seg(ctx, 2.8, -4.4, 7.2, -3.4, p.warnLit, 1.1);
      // 机械双夹爪 + 蓝弧焊点
      seg(ctx, 7.2, -3.4, 8.8, -4.2, p.steelHi, 0.55);
      seg(ctx, 7.2, -3.4, 8.6, -2.3, p.steelHi, 0.55);
      if (live) {
        ctx.fillStyle = p.cyan;
        ctx.beginPath();
        ctx.arc(8.6, -3.3, 0.62, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else {
      const [px, py] = i === 0 ? shoulderPodPt : armMountPt;
      ctx.save();
      ctx.translate(px, py);
      plateGrad(ctx, [[-2.0, -1.6], [2.2, -2.2], [2.4, 1.2], [-1.8, 1.6]], p.gunLit, p.gunDark, p.edge, 0.34);
      poly(ctx, [[-1.4, -1.0], [1.6, -1.4], [1.6, -0.3], [-1.4, 0.1]], pal.mid);
      for (const mx of [-0.8, 0.3, 1.4]) {
        ctx.fillStyle = live ? p.warnLit : p.gunDark;
        ctx.beginPath();
        ctx.arc(mx, 0.55, 0.38, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}

/** 内置系统高质感能量表现（无俗气虚线圈！改为柔和护盾前弧光晕 + 光学瞄准微光） */
function drawSystemGlowLayer(
  ctx: CanvasRenderingContext2D,
  systems: readonly MountedModule[],
  p: E7Pal,
  cx: number,
  cy: number,
  r: number,
): void {
  for (const sys of systems) {
    if (sys.offline) continue;
    if (sys.id === 'shieldgen' || sys.id === 'aegisdome') {
      ctx.save();
      const grad = ctx.createRadialGradient(cx + r * 0.35, cy, r * 0.55, cx + r * 0.15, cy, r * 1.15);
      grad.addColorStop(0, 'rgba(76, 230, 255, 0)');
      grad.addColorStop(0.84, 'rgba(76, 230, 255, 0.14)');
      grad.addColorStop(1, 'rgba(76, 230, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx + r * 0.15, cy, r * 1.15, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.fill();
      ctx.strokeStyle = 'rgba(130, 244, 255, 0.42)';
      ctx.lineWidth = 0.52;
      ctx.beginPath();
      ctx.arc(cx + r * 0.12, cy, r * 0.96, -Math.PI * 0.34, Math.PI * 0.34);
      ctx.stroke();
      ctx.restore();
    } else if (sys.id === 'jammer') {
      ctx.save();
      ctx.strokeStyle = p.jam;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      ctx.arc(cx, cy - r * 0.72, r * 0.42, -Math.PI * 0.78, -Math.PI * 0.22);
      ctx.stroke();
      ctx.restore();
    } else if (sys.id === 'radar' || sys.id === 'targeting') {
      ctx.save();
      ctx.strokeStyle = p.cyan;
      ctx.globalAlpha = 0.48;
      ctx.lineWidth = 0.38;
      ctx.beginPath();
      ctx.moveTo(cx + 3.2, cy - r * 0.68);
      ctx.lineTo(cx + r * 0.95, cy - r * 0.52);
      ctx.stroke();
      ctx.restore();
    }
  }
}

/* ============================================================================
 * 一、「隼」Hawk（armor_hawk · 4.2 头身 · 敏捷反关节高机侦察机 · 3/4 突进战姿）
 *
 * 严格对标概念稿 + HWS 高速整流套壳（大幅放大外甲差分！）：
 * - 裸机：修长敏捷军绿轻装机甲、宽站距反关节双腿、收窄机械腰线、精干小肩与战机窄缝护目镜；
 * - 穿外甲 (`plate`)：
 *   ① 前探锐利战机进气大胸罩 + 阵营冲锋涂装；
 *   ② 双侧大幅外扩斜掠翼状重肩罩（肩宽直接 +45%！）；
 *   ③ 侧腰后掠高速尾裙稳定翼 + 前护裆重甲；
 *   ④ 大型流线小腿整流护胫 + 锐角突击膝甲！
 * ============================================================================ */
function paintE7Hawk(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const p = getE7Pal(opts.dim);
  const mods: SplitModules = splitFrameModules(opts);
  const { swing, bob, recoil, windup, phase, breathY, marchLean, flameBoost } = strideOf(opts);
  const hasPlate = mods.plate.length > 0;
  const hasWing = mods.pack.some((m) => m.id === 'wingpack' && !m.offline);
  const airborne = opts.airborne || hasWing;
  const floatY = airborne ? -2.4 + Math.sin(phase) * 0.85 : bob + breathY * 0.6;

  ctx.save();
  ctx.scale(opts.facing, 1);

  groundShadow(ctx, 0.2, 0.8, hasPlate ? 11.8 : 10.2, 3.6, airborne);
  if (airborne) {
    ctx.fillStyle = p.cyanSoft;
    ctx.beginPath();
    ctx.ellipse(-0.6, 1.2, 5.8 * (0.94 + 0.08 * Math.sin(phase * 2)), 1.6, 0.04, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(0, floatY);
  if (marchLean) {
    ctx.translate(0, -10);
    ctx.rotate(airborne ? marchLean * 1.45 : marchLean * 0.75);
    ctx.translate(0, 10);
  }

  // ── 1. 背部推进背包（无包为轻薄背匣，装 wingpack 展开大展弦比喷射飞翼） ──
  drawPackLayer(ctx, mods.pack, p, pal, -2.0, -19.2, 'hawk', flameBoost, phase);

  // ── 2. 远侧左腿（宽步幅 3/4 英雄外八 A 字突进站姿 · 绝无内扣 X 腿！） ──
  const lLeg = -swing * 2.1;
  ctx.save();
  ctx.translate(lLeg * 0.4, 0);
  // 远侧流线轻装大腿（自右胯干净斜向外展至膝盖）
  plateGrad(ctx, [[1.4, -12.8], [4.8, -12.6], [7.4, -7.4], [4.0, -7.6]], p.topLit, p.deep, p.edge, 0.36);
  jointDisc(ctx, 5.8, -7.5, 1.2, p);
  // 远侧小腿（承接外展膝盖顺势斜下踏地，形成挺拔 A 字步态）
  plateGrad(ctx, [[4.2, -7.4], [7.2, -7.2], [9.0, -1.4], [5.8, -1.4]], p.lit, p.deep, p.edge, 0.36);
  if (hasPlate) {
    // 【HWS 外甲套壳】远侧锐角突击膝盾 + 宽大流线小腿整流罩！
    plateGrad(ctx, [[4.2, -9.8], [8.6, -8.8], [8.2, -5.4], [4.0, -6.4]], p.topLit, p.shade, p.edge, 0.36);
    plateGrad(ctx, [[5.4, -6.6], [9.0, -5.6], [10.4, -1.0], [6.6, -1.2]], p.lit, p.shade, p.edge, 0.38);
  }
  // 机械三趾爪足
  poly(ctx, [[5.0, -1.6], [10.2, -1.2], [11.0, 0.4], [4.6, 0.4]], p.gunDark, p.edge, 0.36);
  poly(ctx, [[6.0, -1.4], [9.0, -1.1], [9.2, -0.2], [5.8, -0.4]], p.gunLit);
  ctx.restore();

  // ── 3. 远侧左臂（明显外展留出负空间）+ 副武器/轻盾 ──
  ctx.save();
  ctx.translate(4.8, -19.8);
  ctx.rotate(-swing * 0.12);
  // 裸机紧致小肩盖
  plateGrad(ctx, [[-1.0, -2.0], [2.4, -1.6], [3.0, 1.2], [-0.8, 1.0]], p.mid, p.deep, p.edge, 0.36);
  if (hasPlate) {
    // 【HWS 外甲套壳】远侧大展角双层斜掠肩甲！
    plateGrad(ctx, [[-1.2, -3.4], [6.2, -4.6], [5.4, 0.2], [-1.0, 1.4]], p.topLit, p.shade, p.edge, 0.38);
    poly(ctx, [[1.4, -3.0], [4.0, -3.4], [3.8, -1.4], [1.2, -1.2]], pal.mid);
    seg(ctx, -0.8, -3.2, 5.6, -4.3, p.bevelHi, 0.34);
  }
  // 明显外展的左上臂与前臂（与躯干间留出帅气负空间）
  poly(ctx, [[0.8, 1.0], [2.8, 1.2], [4.4, 5.4], [2.4, 5.4]], p.gunMid, p.edge, 0.32);
  jointDisc(ctx, 3.4, 5.2, 0.9, p);
  plateGrad(ctx, [[2.2, 4.8], [5.0, 5.0], [5.8, 9.0], [3.4, 8.8]], p.lit, p.shade, p.edge, 0.36);
  if (mods.sub.length > 0) {
    ctx.save();
    ctx.translate(4.8, 6.2);
    drawSubWeaponOrShield(ctx, mods.sub[0]!, p, pal, 0.94);
    ctx.restore();
  } else {
    poly(ctx, [[3.6, 8.6], [5.6, 8.8], [5.2, 10.4], [3.4, 10.2]], p.gunDark, p.edge, 0.32);
  }
  ctx.restore();

  // ── 4. 纤细收腰内构 + 立体骨盆 + 3/4 雕塑感轻装胸甲 ──
  poly(ctx, [[-2.4, -16.8], [2.8, -16.8], [2.2, -13.2], [-2.0, -13.2]], p.gunDark, p.edge, 0.34);
  seg(ctx, -1.2, -16.4, -0.9, -13.6, p.steelHi, 0.45);
  seg(ctx, 1.3, -16.4, 1.0, -13.6, p.steelHi, 0.45);
  // 骨盆装甲（前中脊 + 两侧收腰）
  plateGrad(ctx, [[-3.2, -14.0], [3.8, -14.0], [2.8, -10.6], [-2.4, -10.6]], p.lit, p.shade, p.edge, 0.36);
  poly(ctx, [[-0.6, -14.0], [1.6, -14.0], [1.2, -10.4], [-0.4, -10.4]], p.topLit, p.seam, 0.24);

  // 3/4 雕塑感基础胸甲（左前受光胸块 + 中央胸骨 + 远侧收进暗面胸块）
  plateGrad(ctx, [[-4.8, -21.2], [4.4, -21.2], [5.2, -17.8], [3.0, -15.6], [-3.0, -15.6], [-5.0, -18.2]], p.topLit, p.shade, p.edge, 0.4);
  // 左侧受光斜胸面
  plateGrad(ctx, [[-4.6, -20.8], [0.8, -21.0], [0.6, -16.4], [-4.2, -17.6]], p.hi, p.lit, p.seam, 0.24);
  // 右侧微收暗面斜胸
  plateGrad(ctx, [[1.2, -21.0], [4.4, -20.8], [5.0, -17.8], [1.2, -16.6]], p.mid, p.deep, p.seam, 0.24);
  // 阵营斜向战术涂装条
  poly(ctx, [[-4.2, -19.2], [0.6, -18.8], [0.5, -17.8], [-4.0, -18.2]], pal.mid);
  poly(ctx, [[1.4, -18.8], [4.6, -18.6], [4.4, -17.8], [1.4, -18.0]], pal.shade);
  seg(ctx, -4.4, -20.8, 4.0, -21.0, p.bevelHi, 0.36);

  if (hasPlate) {
    // 【HWS 外甲套壳】① 巨型前探楔形战机进气复合大胸罩（胸体量肉眼暴涨 + 进气百叶 + 鲜明阵营冲锋带！）
    plateGrad(
      ctx,
      [[-5.6, -21.0], [5.4, -21.2], [7.4, -17.2], [4.6, -14.4], [-3.8, -14.6], [-6.2, -17.8]],
      p.hi,
      p.shade,
      p.edge,
      0.42,
    );
    plateGrad(ctx, [[-5.2, -20.6], [1.6, -20.8], [1.2, -15.2], [-5.4, -17.4]], p.hi, p.topLit, p.seam, 0.24);
    poly(ctx, [[-4.8, -19.4], [5.8, -19.0], [5.4, -17.6], [-4.6, -18.0]], pal.lit);
    poly(ctx, [[-4.2, -17.2], [-1.6, -17.2], [-1.4, -16.0], [-4.0, -16.0]], p.gunDeep);
    poly(ctx, [[2.0, -17.0], [4.8, -17.0], [4.6, -15.8], [1.8, -15.8]], p.gunDeep);
    seg(ctx, -5.0, -20.6, 5.0, -20.8, p.bevelHi, 0.4);

    // 【HWS 外甲套壳】② 腰侧高速尾裙稳定翼 + 重型前护裆甲（把纤细腰胯瞬间武装成重突击轮廓！）
    plateGrad(ctx, [[-7.6, -14.4], [-2.8, -14.8], [-2.0, -9.6], [-7.2, -10.8]], p.topLit, p.shade, p.edge, 0.38);
    poly(ctx, [[-7.0, -13.6], [-3.2, -14.0], [-3.0, -12.6], [-6.8, -12.2]], p.warnLit);
    plateGrad(ctx, [[-1.8, -14.4], [4.4, -14.4], [4.8, -9.6], [-1.4, -9.8]], p.lit, p.shade, p.edge, 0.38);
    seg(ctx, -1.4, -14.0, 4.0, -14.0, p.bevelHi, 0.3);
  }

  // ── 5. 雕塑感战机头盔（低矮流线护颊 + 发光窄缝战术护目镜 + 左侧单空速传感针 · 绝无 V 角！） ──
  poly(ctx, [[-1.6, -22.6], [1.8, -22.6], [2.2, -21.0], [-2.0, -21.0]], p.gunDark, p.edge, 0.32);
  plateGrad(
    ctx,
    [[-3.0, -24.2], [-1.6, -27.2], [2.0, -26.8], [3.8, -24.2], [2.8, -22.2], [-2.0, -22.4]],
    p.hi,
    p.shade,
    p.edge,
    0.38,
  );
  // 顶冠流线脊线
  poly(ctx, [[-1.6, -27.0], [1.8, -26.6], [2.4, -25.2], [-2.0, -25.4]], p.topLit);
  // 窄缝战术护目镜（单条凌厉战机面罩）
  poly(ctx, [[0.0, -24.8], [3.7, -24.4], [3.3, -23.1], [0.2, -23.5]], p.gunDeep, p.edge, 0.25);
  poly(ctx, [[0.4, -24.4], [3.3, -24.1], [3.0, -23.4], [0.5, -23.7]], p.cyan);
  seg(ctx, 0.9, -24.1, 2.5, -23.9, p.cyanCore, 0.38);
  // 左侧单根细长空速传感针（现代战机感，绝非 V 角）
  seg(ctx, -1.8, -26.4, -3.2, -30.2, p.steelHi, 0.48);

  // ── 6. 近侧右腿（挺拔外展 A 字英雄站姿 + HWS 流线整流护胫 · 彻底告别内扣 X 腿！） ──
  const rLeg = swing * 2.1;
  ctx.save();
  ctx.translate(rLeg * 0.4, 0);
  // 近侧流线轻装大腿（自左胯向外斜展至外侧膝位，与远侧腿构成挺拔倒 V 开裆）
  plateGrad(ctx, [[-4.4, -12.8], [-1.0, -12.6], [-3.4, -7.2], [-7.0, -7.4]], p.hi, p.mid, p.edge, 0.38);
  seg(ctx, -4.4, -12.2, -6.2, -7.8, p.bevelHi, 0.34);
  jointDisc(ctx, -5.2, -7.2, 1.35, p);
  // 近侧小腿（顺外展膝盖微斜向外下稳健抓地，流畅挺拔无折弯内扣）
  plateGrad(ctx, [[-6.8, -7.0], [-3.6, -6.8], [-4.8, -1.2], [-8.0, -1.4]], p.topLit, p.shade, p.edge, 0.38);
  if (hasPlate) {
    // 【HWS 外甲套壳】③ 锐角突击重膝盾 + 粗壮外扩流线小腿整流护胫！
    plateGrad(ctx, [[-8.2, -10.0], [-2.2, -9.0], [-2.8, -5.2], [-8.4, -6.4]], p.hi, p.mid, p.edge, 0.4);
    poly(ctx, [[-7.4, -9.0], [-2.8, -8.3], [-3.1, -7.2], [-7.6, -8.0]], pal.lit);
    plateGrad(ctx, [[-9.0, -6.2], [-3.4, -5.6], [-4.4, -0.4], [-9.8, -1.0]], p.hi, p.shade, p.edge, 0.42);
    seg(ctx, -8.4, -5.8, -9.2, -1.2, p.bevelHi, 0.38);
  }
  // 机械三趾抓地足
  poly(ctx, [[-9.4, -1.4], [-3.2, -1.0], [-2.4, 0.8], [-10.0, 0.8]], p.gunDark, p.edge, 0.38);
  poly(ctx, [[-8.2, -1.1], [-4.2, -0.8], [-3.8, 0.2], [-8.4, 0.1]], p.gunLit);
  ctx.restore();

  // ── 7. 近侧右臂（外展留负空间）+ 专属重肩甲 + 主武器 (`main`) ──
  ctx.save();
  ctx.translate(-5.4, -20.0 + breathY * 0.4);
  ctx.rotate(swing * 0.12 - recoil * 0.28 + windup * 0.22);
  // 裸机流线基础右肩甲
  plateGrad(ctx, [[-3.0, -2.0], [1.6, -2.2], [2.0, 1.4], [-3.2, 1.2]], p.hi, p.mid, p.edge, 0.38);
  if (hasPlate) {
    // 【HWS 外甲套壳】④ 近侧大幅外展双层掠翼重肩盾（肩宽肉眼暴涨 + 鲜明阵营红斜带！）
    plateGrad(ctx, [[-7.4, -4.8], [2.2, -3.4], [2.6, 1.8], [-5.4, 2.2]], p.hi, p.shade, p.edge, 0.42);
    poly(ctx, [[-5.2, -3.3], [-1.2, -2.6], [-0.6, 1.2], [-4.2, 1.4]], pal.lit);
    seg(ctx, -6.8, -4.4, 1.8, -3.2, p.bevelHi, 0.4);
  }
  // 外展上臂（留出清晰机械负空间）+ 肘关节 + 雕塑前臂
  poly(ctx, [[-3.6, 1.2], [-1.0, 1.2], [-0.4, 5.4], [-3.0, 5.4]], p.gunMid, p.edge, 0.34);
  jointDisc(ctx, -1.7, 5.2, 1.0, p);
  plateGrad(ctx, [[-3.2, 5.0], [-0.2, 4.8], [1.8, 8.8], [-1.2, 9.2]], p.topLit, p.shade, p.edge, 0.38);
  if (mods.main.length > 0) {
    ctx.save();
    ctx.translate(1.2 - recoil * 1.4, 8.2);
    drawMainWeapon(ctx, mods.main[0]!, p, pal, 0.94);
    ctx.restore();
  } else {
    poly(ctx, [[-0.8, 8.8], [1.8, 8.4], [2.0, 10.2], [-0.4, 10.4]], p.gunDark, p.edge, 0.34);
  }
  ctx.restore();

  // ── 8. 外加装备（伴飞双无人机 / 肩挂导弹巢）与清爽内置光效 ──
  drawAuxDevicesLayer(ctx, mods.device, p, pal, [4.6, -24.8], [-5.4, -22.2], phase);
  drawSystemGlowLayer(ctx, mods.system, p, 0, -15.0, 13.0);

  ctx.restore();
  ctx.restore();
}

/* ============================================================================
 * 二、「砧」Anvil（armor_anvil · 3.9 头身 · 宽肩重装主战突击机 · 英雄外八战姿）
 *
 * 精准复刻审定概念稿 + HWS 全胸 ERA 爆反与重裙护胫套壳：
 * - 裸机：深嵌高领三目复眼战盔 + 宽厚斜角主战胸膛 + 外展双臂与宽外八重腿（单看裸机极有霸气）；
 * - 穿外甲 (`plate`)：全胸螺栓 ERA 反应甲矩阵 + 巨型方块双层重肩 + 三片垂膝防爆重裙 + 粗壮螺栓重护胫！
 * ============================================================================ */
function paintE7Anvil(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const p = getE7Pal(opts.dim);
  const mods: SplitModules = splitFrameModules(opts);
  const { swing, bob, recoil, windup, phase, breathY, marchLean, flameBoost } = strideOf(opts);
  const hasPlate = mods.plate.length > 0;
  const hasTracks = mods.plate.some((m) => m.id === 'tracks');
  const airborne = opts.airborne;
  const floatY = airborne ? -2.0 + Math.sin(phase) * 0.75 : bob * 0.85 + breathY * 0.55;

  ctx.save();
  ctx.scale(opts.facing, 1);

  groundShadow(ctx, 0.4, 1.0, hasPlate ? 14.0 : 12.2, 4.4, airborne);
  ctx.save();
  ctx.translate(0, floatY);
  if (marchLean) {
    ctx.translate(0, -11);
    ctx.rotate(marchLean * 0.65);
    ctx.translate(0, 11);
  }

  // ── 1. 背部重型弹鼓双喷口背包 ──
  drawPackLayer(ctx, mods.pack, p, pal, -2.6, -19.0, 'anvil', flameBoost, phase);

  // ── 2. 远侧左腿（宽外八稳健重步站姿！） ──
  const lLeg = -swing * 1.7;
  ctx.save();
  ctx.translate(lLeg * 0.35, 0);
  plateGrad(ctx, [[2.0, -12.6], [6.4, -12.6], [8.2, -6.8], [3.6, -6.8]], p.mid, p.deep, p.edge, 0.38);
  jointDisc(ctx, 5.8, -6.8, 1.25, p);
  plateGrad(ctx, [[3.4, -6.8], [8.0, -6.8], [10.0, -1.0], [4.8, -1.0]], p.mid, p.deep, p.edge, 0.38);
  if (hasPlate) {
    // 【HWS 外甲套壳】远侧重型护膝 + 加宽重型护胫
    plateGrad(ctx, [[3.6, -9.2], [8.8, -8.8], [8.4, -5.0], [3.2, -5.4]], p.topLit, p.shade, p.edge, 0.38);
    plateGrad(ctx, [[4.6, -5.8], [9.8, -5.4], [11.2, -0.8], [5.4, -0.8]], p.lit, p.shade, p.edge, 0.4);
  }
  poly(ctx, [[4.2, -1.4], [11.2, -1.0], [11.8, 1.0], [3.8, 1.0]], p.gunDark, p.edge, 0.38);
  poly(ctx, [[5.4, -1.2], [9.8, -0.9], [10.0, 0.2], [5.2, 0.1]], p.gunLit);
  ctx.restore();

  // ── 3. 远侧左臂（外展留负空间）+ 巨型警示塔盾 / 副武器 ──
  ctx.save();
  ctx.translate(6.6, -19.2);
  ctx.rotate(-swing * 0.1);
  plateGrad(ctx, [[-1.4, -2.6], [3.6, -2.0], [4.2, 2.0], [-1.0, 1.8]], p.mid, p.deep, p.edge, 0.38);
  if (hasPlate) {
    plateGrad(ctx, [[-1.6, -4.4], [6.0, -3.4], [6.4, 2.2], [-1.0, 2.4]], p.topLit, p.shade, p.edge, 0.42);
    poly(ctx, [[1.4, -2.6], [4.6, -2.2], [4.8, -0.4], [1.6, -0.8]], pal.mid);
  }
  // 外展左上臂与重前臂
  poly(ctx, [[1.2, 1.6], [4.0, 1.8], [5.2, 6.0], [2.4, 6.0]], p.gunMid, p.edge, 0.34);
  jointDisc(ctx, 3.8, 5.8, 1.05, p);
  plateGrad(ctx, [[2.0, 5.2], [5.6, 5.4], [6.2, 9.6], [2.8, 9.4]], p.lit, p.shade, p.edge, 0.38);
  if (mods.sub.length > 0) {
    ctx.save();
    ctx.translate(5.6, 6.4);
    drawSubWeaponOrShield(ctx, mods.sub[0]!, p, pal, 1.04);
    ctx.restore();
  } else {
    poly(ctx, [[3.0, 9.2], [5.8, 9.4], [5.4, 11.2], [2.8, 11.0]], p.gunDark, p.edge, 0.34);
  }
  ctx.restore();

  // ── 4. 厚实腰盆 + 3/4 雕塑感宽肩主战胸膛 ──
  poly(ctx, [[-4.2, -15.4], [4.6, -15.4], [4.0, -12.6], [-3.8, -12.6]], p.gunDark, p.edge, 0.36);
  plateGrad(ctx, [[-5.6, -13.2], [5.8, -13.2], [4.8, -9.8], [-4.8, -9.8]], p.lit, p.shade, p.edge, 0.38);
  poly(ctx, [[-1.6, -13.2], [1.8, -13.2], [1.4, -9.4], [-1.4, -9.4]], p.topLit, p.seam, 0.24);

  // 基础雕塑感重甲胸膛（分块受光斜面 + 标志性红带！）
  plateGrad(
    ctx,
    [[-6.8, -21.6], [6.6, -21.6], [7.6, -16.8], [5.0, -14.2], [-5.0, -14.2], [-7.2, -17.4]],
    p.hi,
    p.shade,
    p.edge,
    0.42,
  );
  plateGrad(ctx, [[-6.4, -21.2], [1.6, -21.2], [1.2, -14.8], [-6.4, -17.4]], p.hi, p.topLit, p.seam, 0.24);
  plateGrad(ctx, [[2.0, -21.2], [6.4, -21.2], [7.2, -16.8], [2.0, -14.8]], p.mid, p.deep, p.seam, 0.24);
  poly(ctx, [[-6.6, -18.8], [6.6, -18.4], [6.2, -17.1], [-6.4, -17.5]], pal.mid);
  seg(ctx, -6.2, -21.0, 6.0, -21.0, p.bevelHi, 0.4);

  if (hasPlate) {
    // 【HWS 外甲套壳】① 全胸螺栓爆炸反应装甲（ERA 矩阵套壳！）
    plateGrad(
      ctx,
      [[-7.6, -21.0], [7.4, -21.0], [8.6, -16.0], [5.8, -13.4], [-5.8, -13.4], [-8.0, -16.8]],
      p.topLit,
      p.shade,
      p.edge,
      0.42,
    );
    const eraCols = [-6.4, -2.1, 2.2];
    for (const ex of eraCols) {
      plateGrad(ctx, [[ex, -20.4], [ex + 3.8, -20.4], [ex + 4.1, -17.5], [ex + 0.2, -17.5]], p.hi, p.lit, p.seam, 0.3);
      plateGrad(ctx, [[ex + 0.3, -17.1], [ex + 3.9, -17.1], [ex + 3.6, -14.2], [ex, -14.2]], p.lit, p.shade, p.seam, 0.3);
      rivet(ctx, ex + 0.8, -19.8, p);
      rivet(ctx, ex + 3.2, -19.8, p);
    }
    poly(ctx, [[-6.6, -18.6], [6.6, -18.2], [6.4, -17.3], [-6.4, -17.7]], pal.lit);

    // 【HWS 外甲套壳】② 三片巨型螺栓防爆前/侧裙甲围板（垂至大腿中段！）
    plateGrad(ctx, [[-8.6, -13.6], [-3.2, -13.8], [-2.8, -7.6], [-8.2, -8.4]], p.hi, p.shade, p.edge, 0.4);
    plateGrad(ctx, [[-2.6, -13.8], [2.6, -13.8], [2.4, -7.2], [-2.4, -7.2]], p.hi, p.mid, p.edge, 0.4);
    plateGrad(ctx, [[3.0, -13.8], [8.0, -13.4], [7.8, -8.0], [2.8, -7.8]], p.mid, p.deep, p.edge, 0.38);
    seg(ctx, -7.8, -10.8, -3.4, -10.8, p.seam, 0.3);
    seg(ctx, -2.0, -10.6, 2.0, -10.6, p.seam, 0.3);
    seg(ctx, 3.4, -10.6, 7.4, -10.4, p.seam, 0.3);
  }

  // ── 5. 高领防爆护颈 + 堡垒三目复眼战盔（冷酷硬核，零高达元素！） ──
  plateGrad(ctx, [[-5.2, -23.6], [5.2, -23.6], [6.2, -21.0], [-6.2, -21.0]], p.lit, p.deep, p.edge, 0.38);
  poly(ctx, [[-4.6, -23.2], [4.6, -23.2], [4.2, -21.6], [-4.2, -21.6]], p.gunDeep);
  plateGrad(
    ctx,
    [[-3.0, -24.4], [-1.8, -26.9], [2.0, -26.9], [3.4, -24.6], [2.6, -21.8], [-2.4, -21.8]],
    p.hi,
    p.shade,
    p.edge,
    0.4,
  );
  poly(ctx, [[-1.0, -24.6], [2.8, -24.4], [2.6, -22.5], [-0.8, -22.7]], p.gunDeep, p.edge, 0.25);
  ctx.fillStyle = p.cyan;
  ctx.beginPath();
  ctx.arc(0.95, -23.9, 0.62, 0, Math.PI * 2);
  ctx.arc(0.05, -23.1, 0.42, 0, Math.PI * 2);
  ctx.arc(1.9, -23.1, 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = p.cyanCore;
  ctx.beginPath();
  ctx.arc(0.88, -24.0, 0.24, 0, Math.PI * 2);
  ctx.fill();

  // ── 6. 近侧右腿（宽外八肌肉感重步腿 + HWS 螺栓重护胫） ──
  const rLeg = swing * 1.7;
  ctx.save();
  ctx.translate(rLeg * 0.35, 0);
  plateGrad(ctx, [[-6.8, -12.4], [-1.8, -12.6], [-2.2, -6.6], [-7.4, -6.4]], p.hi, p.mid, p.edge, 0.38);
  jointDisc(ctx, -4.8, -6.6, 1.35, p);
  plateGrad(ctx, [[-7.6, -6.8], [-2.2, -6.6], [-3.4, -0.8], [-9.2, -0.8]], p.topLit, p.shade, p.edge, 0.4);
  if (hasPlate) {
    // 【HWS 外甲套壳】③ 厚重斜面护膝 + 加宽外扩重护胫！
    plateGrad(ctx, [[-8.2, -9.4], [-1.2, -9.2], [-1.6, -5.0], [-8.6, -5.2]], p.hi, p.mid, p.edge, 0.4);
    plateGrad(ctx, [[-10.2, -5.8], [-2.0, -5.4], [-2.8, -0.2], [-11.0, -0.4]], p.hi, p.shade, p.edge, 0.42);
    seg(ctx, -9.6, -5.2, -10.2, -0.6, p.bevelHi, 0.38);
    if (hasTracks) {
      poly(ctx, [[-12.0, -3.2], [-9.2, -3.2], [-9.4, 0.8], [-12.2, 0.6]], p.gunDark, p.edge, 0.38);
      seg(ctx, -11.2, -2.4, -11.4, 0.0, p.warnLit, 0.65);
    }
  }
  poly(ctx, [[-10.4, -1.0], [-2.4, -0.8], [-2.0, 1.2], [-11.0, 1.2]], p.gunDark, p.edge, 0.38);
  poly(ctx, [[-9.2, -0.8], [-4.2, -0.6], [-4.0, 0.4], [-9.4, 0.4]], p.gunLit);
  ctx.restore();

  // ── 7. 近侧右臂（外展留负空间）+ 巨型重肩甲 + 重型主炮 ──
  ctx.save();
  ctx.translate(-7.2, -19.6 + breathY * 0.35);
  ctx.rotate(swing * 0.1 - recoil * 0.28 + windup * 0.2);
  plateGrad(ctx, [[-3.6, -2.6], [2.2, -2.8], [2.6, 2.2], [-3.8, 2.0]], p.hi, p.mid, p.edge, 0.4);
  if (hasPlate) {
    // 【HWS 外甲套壳】④ 近侧超厚双层重装甲大肩块！
    plateGrad(ctx, [[-6.6, -4.6], [2.8, -4.0], [3.4, 2.8], [-5.8, 3.0]], p.hi, p.shade, p.edge, 0.44);
    poly(ctx, [[-5.2, -0.4], [2.4, -0.2], [2.2, 1.1], [-5.0, 1.1]], pal.lit);
    seg(ctx, -6.0, -4.2, 2.2, -3.6, p.bevelHi, 0.4);
    rivet(ctx, -5.0, -3.2, p);
    rivet(ctx, 1.4, -2.8, p);
  }
  // 外展右上臂与粗壮重前臂
  poly(ctx, [[-4.0, 2.0], [-0.4, 2.0], [0.4, 6.4], [-3.2, 6.4]], p.gunMid, p.edge, 0.36);
  jointDisc(ctx, -1.4, 6.2, 1.2, p);
  plateGrad(ctx, [[-3.6, 5.8], [0.4, 5.6], [2.4, 9.6], [-1.4, 10.2]], p.topLit, p.shade, p.edge, 0.4);
  if (mods.main.length > 0) {
    ctx.save();
    ctx.translate(0.6 - recoil * 1.6, 8.6);
    drawMainWeapon(ctx, mods.main[0]!, p, pal, 1.02);
    ctx.restore();
  } else {
    poly(ctx, [[-1.0, 9.6], [2.4, 9.2], [2.6, 11.2], [-0.6, 11.4]], p.gunDark, p.edge, 0.36);
  }
  ctx.restore();

  // ── 8. 肩顶高置微导弹巢 / 外加装备 + 清爽护盾前弧光效 ──
  drawAuxDevicesLayer(ctx, mods.device, p, pal, [4.2, -26.8], [-5.4, -22.6], phase);
  drawSystemGlowLayer(ctx, mods.system, p, 0, -14.5, 14.5);

  ctx.restore();
  ctx.restore();
}

/* ============================================================================
 * 三、「炉」Forge（armor_forge · 3.9 头身 · 无头嵌胸武装机首重工支援步行机）
 *
 * 彻底告别“方箱垃圾桶”！重塑为 **前探武装直升机鼻式无头斜面重工步行机** + HWS 爆甲套壳：
 * - 裸机（标准重工平台）：前探斜角装甲机首（内嵌青蓝多镜全景光电舱）+ 收窄工业腰盘 + 宽外八液压反关节双足；
 * - 穿外甲 (`plate` · HWS 重装牛级重工防爆套壳！)：
 *   ① 环抱光电舱四周的**重型前探防爆眉檐 + 斜切前胸重型防爆大护罩**（带醒目黄黑警示带，胸体量暴增！）；
 *   ② 双侧大幅外扩的**斜棱重工双层工程大肩箱**；
 *   ③ 垂至大腿中段的**巨型三片前倾防爆围裙甲（Heavy Blast Apron）**；
 *   ④ 粗壮**外覆重工防爆护胫与大号防后坐力液压靴罩**！
 * ============================================================================ */
function paintE7Forge(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const p = getE7Pal(opts.dim);
  const mods: SplitModules = splitFrameModules(opts);
  const { swing, bob, recoil, windup, phase, breathY, marchLean, flameBoost } = strideOf(opts);
  const hasPlate = mods.plate.length > 0;
  const airborne = opts.airborne;
  const floatY = airborne ? -1.8 + Math.sin(phase) * 0.72 : bob * 0.75 + breathY * 0.5;

  ctx.save();
  ctx.scale(opts.facing, 1);

  groundShadow(ctx, 0.2, 1.2, hasPlate ? 14.2 : 12.0, 4.4, airborne);
  ctx.save();
  ctx.translate(0, floatY);
  if (marchLean) {
    ctx.translate(0, -11);
    ctx.rotate(marchLean * 0.6);
    ctx.translate(0, 11);
  }

  // ── 1. 背部大型折叠相控阵雷达/护盾发生背箱 ──
  drawPackLayer(ctx, mods.pack, p, pal, -2.4, -19.8, 'forge', flameBoost, phase);

  // ── 2. 远侧重工反关节液压腿（宽外八稳重防后坐力站姿 · 裸机也带扎实轻甲壳） ──
  const lLeg = -swing * 1.5;
  ctx.save();
  ctx.translate(lLeg * 0.35, 0);
  plateGrad(ctx, [[1.8, -12.2], [6.8, -12.2], [6.2, -6.4], [1.6, -6.6]], p.lit, p.deep, p.edge, 0.36);
  jointDisc(ctx, 4.0, -6.4, 1.3, p);
  plateGrad(ctx, [[2.4, -6.4], [6.6, -6.2], [9.8, -1.0], [5.2, -0.8]], p.mid, p.deep, p.edge, 0.38);
  if (hasPlate) {
    // 【HWS 外甲套壳】远侧黄黑重型防撞膝甲 + 外扩斜切重护胫
    plateGrad(ctx, [[2.8, -8.6], [8.0, -8.0], [7.4, -4.8], [2.4, -5.2]], p.warnLit, p.warnShade, p.edge, 0.36);
    plateGrad(ctx, [[4.2, -5.6], [9.8, -5.0], [11.4, -0.6], [6.0, -0.6]], p.lit, p.shade, p.edge, 0.4);
  }
  poly(ctx, [[4.4, -1.2], [11.8, -0.8], [12.4, 1.2], [3.8, 1.2]], p.gunDark, p.edge, 0.38);
  poly(ctx, [[5.6, -1.0], [10.4, -0.6], [10.6, 0.4], [5.4, 0.3]], p.gunLit);
  ctx.restore();

  // ── 3. 远侧左臂（外展留负空间）+ 磁力破障重锤 / 塔盾 / 副武 ──
  ctx.save();
  ctx.translate(7.4, -18.8);
  ctx.rotate(-swing * 0.1);
  plateGrad(ctx, [[-1.4, -2.4], [3.4, -1.8], [3.8, 2.0], [-1.0, 1.8]], p.mid, p.deep, p.edge, 0.38);
  if (hasPlate) {
    // 【HWS 外甲套壳】远侧斜切倒角重工防爆大肩箱（切角削去方盒呆板感！）
    plateGrad(ctx, [[-1.6, -4.4], [4.6, -4.2], [6.8, -2.0], [6.6, 2.4], [-0.8, 2.6]], p.topLit, p.shade, p.edge, 0.42);
    drawHazardBand(ctx, [[1.0, 0.4], [5.8, 0.8], [5.6, 2.1], [0.8, 1.7]], p, 1.45);
  }
  poly(ctx, [[1.2, 1.8], [4.0, 2.0], [5.2, 6.0], [2.4, 5.8]], p.gunMid, p.edge, 0.34);
  jointDisc(ctx, 3.8, 5.8, 1.05, p);
  plateGrad(ctx, [[2.0, 5.0], [5.6, 5.2], [6.2, 9.2], [2.8, 9.0]], p.lit, p.shade, p.edge, 0.38);
  if (mods.sub.length > 0) {
    ctx.save();
    ctx.translate(5.0, 6.2);
    drawSubWeaponOrShield(ctx, mods.sub[0]!, p, pal, 0.98);
    ctx.restore();
  } else {
    poly(ctx, [[3.0, 8.8], [5.8, 9.0], [5.4, 10.8], [2.8, 10.6]], p.gunDark, p.edge, 0.34);
  }
  ctx.restore();

  // ── 4. 粗壮机械回转腰盘 + 扎实骨盆轻甲 + 武装机首式无头斜角主躯干 ──
  poly(ctx, [[-4.8, -13.8], [5.0, -13.8], [4.2, -11.4], [-4.0, -11.4]], p.gunDark, p.edge, 0.36);
  plateGrad(ctx, [[-5.6, -12.6], [5.8, -12.6], [4.4, -9.2], [-4.6, -9.2]], p.lit, p.shade, p.edge, 0.36);
  poly(ctx, [[-1.6, -12.6], [1.8, -12.6], [1.4, -9.0], [-1.4, -9.0]], p.topLit, p.seam, 0.24);

  // 雕塑感前探武装机首式主躯干（斜切六边形流线重工轮廓，彻底摆脱方盒呆板感！）
  plateGrad(
    ctx,
    [[-7.0, -21.6], [-3.6, -24.8], [5.4, -24.4], [8.6, -19.8], [7.2, -14.8], [4.6, -13.2], [-4.8, -13.2], [-7.8, -17.4]],
    p.hi,
    p.shade,
    p.edge,
    0.42,
  );
  // 受光上斜顶盖
  plateGrad(ctx, [[-6.8, -21.4], [-3.4, -24.6], [5.2, -24.2], [7.6, -20.8], [-1.2, -21.2]], p.hi, p.topLit, p.seam, 0.26);
  // 侧面暗影收面
  plateGrad(ctx, [[-7.6, -17.4], [-1.2, -21.2], [-1.6, -13.6], [-4.6, -13.4]], p.lit, p.shade, p.seam, 0.24);
  // 阵营识别色带
  poly(ctx, [[-7.0, -16.8], [7.2, -16.6], [6.6, -15.2], [-6.6, -15.4]], pal.mid);
  seg(ctx, -3.4, -24.4, 5.2, -24.0, p.bevelHi, 0.42);

  // 标志性「无头嵌胸式武装多镜全景光电舱」（斜嵌在机首前坡面！）
  poly(ctx, [[-0.6, -21.6], [7.2, -21.0], [8.0, -17.8], [-0.2, -18.2]], p.gunDeep, p.edge, 0.36);
  poly(ctx, [[1.0, -20.8], [6.8, -20.4], [7.2, -18.6], [1.2, -19.0]], p.cyan);
  seg(ctx, 1.6, -20.3, 6.2, -19.9, p.cyanCore, 0.45);
  // 左侧辅助激光测距双孔
  ctx.fillStyle = p.warnLit;
  ctx.beginPath();
  ctx.arc(0.3, -19.6, 0.56, 0, Math.PI * 2);
  ctx.fill();

  if (hasPlate) {
    // 【HWS 外甲套壳】① 斜切六边形前探防爆眉檐 + 巨型前胸重护盾甲（环抱光电舱，精悍凌厉而非方盒！）
    plateGrad(
      ctx,
      [[-8.0, -21.8], [-4.2, -26.4], [5.6, -25.8], [9.4, -21.2], [8.6, -20.4], [-7.6, -21.2]],
      p.hi,
      p.lit,
      p.edge,
      0.42,
    );
    seg(ctx, -4.0, -26.0, 5.4, -25.4, p.bevelHi, 0.44);
    seg(ctx, 0.8, -25.6, 1.4, -21.0, p.seam, 0.3);
    // 下胸前探重型斜甲护胸 + 醒目黄黑工业警戒带
    plateGrad(ctx, [[-8.6, -18.0], [8.8, -17.4], [9.6, -13.2], [-8.0, -13.6]], p.topLit, p.shade, p.edge, 0.42);
    drawHazardBand(ctx, [[-7.8, -15.6], [8.4, -15.2], [8.8, -13.6], [-7.4, -14.0]], p, 1.7);

    // 【HWS 外甲套壳】② 巨型三片前倾防爆重裙甲（Heavy Blast Apron）+ 侧胯散热翼
    plateGrad(ctx, [[-9.8, -13.6], [-3.8, -13.8], [-3.4, -7.2], [-9.4, -8.2]], p.hi, p.shade, p.edge, 0.4);
    plateGrad(ctx, [[-3.2, -13.8], [3.6, -13.8], [3.4, -6.8], [-3.0, -6.8]], p.hi, p.mid, p.edge, 0.42);
    plateGrad(ctx, [[4.0, -13.6], [8.8, -13.2], [8.4, -7.8], [3.8, -7.6]], p.mid, p.deep, p.edge, 0.38);
    poly(ctx, [[-2.4, -12.6], [2.8, -12.6], [2.6, -11.0], [-2.2, -11.0]], pal.lit);
  }

  // ── 5. 近侧重工反关节液压腿（宽外八稳重站姿 + HWS 重护胫） ──
  const rLeg = swing * 1.5;
  ctx.save();
  ctx.translate(rLeg * 0.35, 0);
  plateGrad(ctx, [[-6.8, -12.0], [-1.4, -12.2], [-3.4, -6.0], [-8.8, -6.2]], p.hi, p.mid, p.edge, 0.38);
  jointDisc(ctx, -6.0, -6.0, 1.4, p);
  plateGrad(ctx, [[-8.4, -6.0], [-3.8, -5.8], [-2.2, -0.6], [-7.4, -0.4]], p.topLit, p.shade, p.edge, 0.4);
  if (hasPlate) {
    // 【HWS 外甲套壳】③ 重工黄黑防爆护膝 + 超厚斜切外扩重护胫！
    plateGrad(ctx, [[-9.4, -8.6], [-2.0, -8.2], [-2.6, -4.6], [-9.8, -5.0]], p.warnLit, p.warnMid, p.edge, 0.4);
    plateGrad(ctx, [[-9.6, -5.0], [-2.8, -4.6], [-1.2, 0.0], [-8.8, 0.2]], p.hi, p.shade, p.edge, 0.42);
    seg(ctx, -9.0, -4.6, -8.2, -0.2, p.bevelHi, 0.38);
  }
  poly(ctx, [[-9.4, -0.8], [-0.8, -0.4], [-0.2, 1.6], [-10.0, 1.6]], p.gunDark, p.edge, 0.4);
  poly(ctx, [[-8.2, -0.6], [-3.0, -0.3], [-2.6, 0.7], [-8.4, 0.6]], p.gunLit);
  ctx.restore();

  // ── 6. 近侧右臂（外展留负空间）+ 斜切倒角重工大肩箱 + 主武器 ──
  ctx.save();
  ctx.translate(-7.8, -19.2 + breathY * 0.35);
  ctx.rotate(swing * 0.08 - recoil * 0.26 + windup * 0.18);
  plateGrad(ctx, [[-3.6, -2.4], [2.2, -2.6], [2.6, 2.2], [-3.8, 2.0]], p.hi, p.mid, p.edge, 0.4);
  if (hasPlate) {
    // 【HWS 外甲套壳】④ 近侧超宽双层斜切倒角重工大肩箱（带顶角切斜+阵营标识，绝不方正死板！）
    plateGrad(ctx, [[-7.4, -2.6], [-5.0, -5.0], [2.8, -4.2], [3.6, 3.0], [-6.4, 3.2]], p.hi, p.shade, p.edge, 0.44);
    poly(ctx, [[-5.6, -2.8], [1.8, -2.4], [1.6, -1.1], [-5.4, -1.5]], pal.lit);
    drawHazardBand(ctx, [[-6.0, 0.6], [2.4, 0.8], [2.2, 2.3], [-5.8, 2.1]], p, 1.5);
    seg(ctx, -4.8, -4.6, 2.4, -3.9, p.bevelHi, 0.42);
  }
  poly(ctx, [[-4.0, 2.0], [-0.4, 2.0], [0.4, 6.2], [-3.2, 6.2]], p.gunMid, p.edge, 0.36);
  jointDisc(ctx, -1.4, 6.0, 1.2, p);
  plateGrad(ctx, [[-3.6, 5.6], [0.4, 5.4], [2.4, 9.2], [-1.4, 9.8]], p.topLit, p.shade, p.edge, 0.4);
  if (mods.main.length > 0) {
    ctx.save();
    ctx.translate(0.0 - recoil * 1.5, 8.6);
    drawMainWeapon(ctx, mods.main[0]!, p, pal, 1.0);
    ctx.restore();
  } else {
    poly(ctx, [[-1.0, 9.2], [2.2, 8.8], [2.4, 10.6], [-0.6, 10.8]], p.gunDark, p.edge, 0.36);
  }
  ctx.restore();

  // ── 7. 双外加装备（背肩上方整备机械臂 + 伴飞双蜂群无人机，与左右武装零遮挡！） ──
  drawAuxDevicesLayer(ctx, mods.device, p, pal, [4.6, -26.4], [3.8, -23.6], phase);
  drawSystemGlowLayer(ctx, mods.system, p, 0, -14.8, 14.8);

  ctx.restore();
  ctx.restore();
}

export const E7_MECHA_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  armor_hawk: { paint: paintE7Hawk, ringRx: 12.2, ringRy: 5.2, barY: 5.6, hitTop: 31 },
  armor_anvil: { paint: paintE7Anvil, ringRx: 13.8, ringRy: 5.8, barY: 6.4, hitTop: 31 },
  armor_forge: { paint: paintE7Forge, ringRx: 13.6, ringRy: 5.7, barY: 6.2, hitTop: 32 },
};
