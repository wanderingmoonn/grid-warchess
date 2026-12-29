/**
 * 时代 8 聚变时代（E8）其余 6 个建筑 / 经济 / 重装召唤单位高精度斜俯视微缩美术：
 * - 建筑（3 座）：聚变堆 (`armor_fusion`) / 装配总厂 (`armor_yard`) / 战区指挥车坞 (`armor_cmd`)
 * - 经济单位（2 台）：元素铸造局 (`armor_forge8`) / 合成食品局 (`armor_food8`)
 * - 重装召唤空军（1 台）：重装无人机 (`armor_drone2`)
 *
 * 与 E8 三台主力机甲统一采用「冷冽珠光钛白 / 隐身舰灰钢 + 高能聚变青蓝 / 等离子金」次世代涂装语言。
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';

interface E8SupPal {
  hi: string;
  topLit: string;
  lit: string;
  mid: string;
  shade: string;
  deep: string;
  steelHi: string;
  gunLit: string;
  gunMid: string;
  gunDark: string;
  gunDeep: string;
  cyan: string;
  cyanCore: string;
  cyanSoft: string;
  goldLit: string;
  goldMid: string;
  bioLit: string;
  bioMid: string;
  edge: string;
  seam: string;
}

function getPal(dim: boolean): E8SupPal {
  return {
    hi: dim ? '#aeb7bf' : '#d6e2ec',
    topLit: dim ? '#96a0a9' : '#b2c4d4',
    lit: dim ? '#79848f' : '#8599ad',
    mid: dim ? '#5b6672' : '#5e7389',
    shade: dim ? '#404954' : '#3d4f63',
    deep: dim ? '#282f37' : '#243140',
    steelHi: dim ? '#adb4ba' : '#c6d2dc',
    gunLit: dim ? '#5e6670' : '#637180',
    gunMid: dim ? '#41474f' : '#3e4855',
    gunDark: dim ? '#282d33' : '#242b34',
    gunDeep: dim ? '#191d22' : '#141920',
    cyan: dim ? '#76a4b0' : '#3bf0ff',
    cyanCore: dim ? '#cde4ea' : '#e0ffff',
    cyanSoft: dim ? 'rgba(110, 160, 175, 0.20)' : 'rgba(59, 240, 255, 0.28)',
    goldLit: dim ? '#bfa972' : '#ffd25a',
    goldMid: dim ? '#998450' : '#d89b28',
    bioLit: dim ? '#7ba892' : '#4ce6a0',
    bioMid: dim ? '#4f7a68' : '#21a66c',
    edge: dim ? 'rgba(22, 27, 34, 0.64)' : 'rgba(15, 22, 32, 0.80)',
    seam: dim ? 'rgba(22, 27, 34, 0.34)' : 'rgba(15, 22, 32, 0.45)',
  };
}

type Pt = readonly [number, number];

function poly(ctx: CanvasRenderingContext2D, pts: ReadonlyArray<Pt>, fill: string | CanvasGradient, stroke?: string, lw = 0.44): void {
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]![0], pts[i]![1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

function plateGrad(ctx: CanvasRenderingContext2D, pts: ReadonlyArray<Pt>, c0: string, c1: string, stroke?: string, lw = 0.42): void {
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

function seg(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string, width: number): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.stroke();
}

/* ============================================================================
 * 1. 聚变堆（armor_fusion · +280 供电 · 建筑）
 *    标志性托卡马克磁约束聚变穹顶 + 发光青蓝等离子环芯 + 双散热鳍塔 + 超导输电塔
 * ============================================================================ */
function paintArmorFusion(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const p = getPal(opts.dim);
  const idle = opts.idle;
  const animT = idle ? idle.wheel * 2.4 : (opts.time ?? 0);
  const pulse = 0.85 + 0.15 * Math.sin(animT * 1.8);

  poly(ctx, [[-13.8, 1.4], [2.4, -6.4], [15.6, 1.2], [0.8, 7.4]], 'rgba(14, 20, 28, 0.36)');

  // 八角钛灰能量基座
  plateGrad(ctx, [[-13.4, 0.0], [0.0, -6.6], [13.4, 0.0], [0.0, 6.2]], p.topLit, p.deep, p.edge, 0.56);
  plateGrad(ctx, [[-11.6, 0.0], [0.0, -5.6], [11.6, 0.0], [0.0, 5.2]], p.gunLit, p.gunDeep, p.seam, 0.35);

  // 后侧双巨型斜立聚变散热电容鳍翼
  plateGrad(ctx, [[-12.0, -2.0], [-10.4, -14.8], [-6.8, -13.4], [-7.4, -0.8]], p.hi, p.shade, p.edge, 0.44);
  plateGrad(ctx, [[7.2, -1.6], [6.6, -13.6], [10.4, -15.0], [11.8, -2.2]], p.topLit, p.deep, p.edge, 0.44);
  ctx.save();
  ctx.globalAlpha = 0.72 + 0.28 * pulse;
  seg(ctx, -9.8, -12.8, -8.4, -3.2, p.cyan, 0.65);
  seg(ctx, 9.6, -13.0, 8.6, -3.2, p.cyan, 0.65);
  ctx.restore();

  // 中央标志性「托卡马克磁约束环形反应堆核心」
  ctx.beginPath();
  ctx.ellipse(0, -3.2, 8.8, 4.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = p.shade;
  ctx.fill();
  ctx.strokeStyle = p.edge;
  ctx.lineWidth = 0.5;
  ctx.stroke();

  // 发光青蓝磁约束等离子反应球芯 + 旋转超导磁环
  const coreG = ctx.createRadialGradient(-1.2, -9.6, 1.0, 0, -8.6, 7.6);
  coreG.addColorStop(0, p.cyanCore);
  coreG.addColorStop(0.5, p.cyan);
  coreG.addColorStop(1, 'rgba(30, 120, 170, 0.25)');
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.beginPath();
  ctx.arc(0, -8.6, 6.6, 0, Math.PI * 2);
  ctx.fillStyle = coreG;
  ctx.fill();
  if (idle) {
    ctx.strokeStyle = p.cyanCore;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.ellipse(0, -8.6, 6.2, 2.2, Math.sin(animT * 0.7) * 0.45, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // 三道弧形钛白超导磁约束拱肋笼罩等离子芯
  for (const [rx, ry] of [[-5.6, -3.8], [0, -2.6], [5.6, -3.8]] as const) {
    plateGrad(
      ctx,
      [[rx - 1.4, ry], [rx * 0.4 - 1.0, -16.8], [rx * 0.4 + 1.0, -16.8], [rx + 1.4, ry]],
      p.hi,
      p.shade,
      p.edge,
      0.42,
    );
  }
  plateGrad(ctx, [[-4.8, -16.6], [0, -18.8], [4.8, -16.6], [0, -14.6]], p.hi, p.mid, p.edge, 0.45);
  poly(ctx, [[-3.2, -16.6], [0, -17.9], [3.2, -16.6], [0, -15.4]], pal.lit);
  seg(ctx, 0, -18.8, 0, -24.4, p.steelHi, 0.9);
  ctx.fillStyle = p.cyan;
  ctx.beginPath();
  ctx.arc(0, -24.8, idle ? 1.15 + 0.35 * (pulse - 0.85) * 4 : 1.15, 0, Math.PI * 2);
  ctx.fill();
}

/* ============================================================================
 * 2. 装配总厂（armor_yard · 双产能整备半价 · 建筑）
 *    双跨珠光钛龙门架 + 往复巡航金色滑车与扫描全息焊光
 * ============================================================================ */
function paintArmorYard(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const p = getPal(opts.dim);
  const idle = opts.idle;
  const slide = idle ? idle.sway * 1.55 : 0;
  const weldPulse = idle ? 0.65 + 0.35 * Math.sin(idle.wheel * 6.4) : 1;
  poly(ctx, [[-14.2, 1.6], [2.6, -6.6], [16.0, 1.4], [0.8, 7.6]], 'rgba(14, 20, 28, 0.38)');

  plateGrad(ctx, [[-13.8, 0.0], [0.0, -6.8], [13.8, 0.0], [0.0, 6.4]], p.topLit, p.deep, p.edge, 0.56);
  poly(ctx, [[-8.6, 0.0], [0.0, -4.2], [8.6, 0.0], [0.0, 4.2]], p.gunDark, p.cyan, 0.55);
  seg(ctx, -5.2, -0.4, 0.0, -2.8, p.cyan, 0.7);
  seg(ctx, 0.0, 2.8, 5.2, 0.4, p.cyan, 0.7);

  plateGrad(ctx, [[-12.0, -0.6], [-12.0, -11.4], [-5.4, -8.2], [-5.4, 2.4]], p.hi, p.shade, p.edge, 0.48);
  plateGrad(ctx, [[-5.4, 2.4], [-5.4, -8.2], [-2.2, -9.8], [-2.2, 0.8]], p.mid, p.deep, p.edge, 0.48);
  plateGrad(ctx, [[-12.0, -11.4], [-8.8, -13.0], [-2.2, -9.8], [-5.4, -8.2]], p.hi, p.topLit, p.edge, 0.44);
  poly(ctx, [[-11.2, -9.2], [-6.0, -6.6], [-6.0, -4.8], [-11.2, -7.4]], p.cyan);
  poly(ctx, [[-11.2, -5.8], [-6.0, -3.2], [-6.0, -1.8], [-11.2, -4.4]], pal.lit);

  for (const dx of [-2.4, 2.8]) {
    plateGrad(ctx, [[-3.8 + dx, -4.2 + dx * 0.4], [-3.8 + dx, -20.8 + dx * 0.4], [-1.6 + dx, -20.8 + dx * 0.4], [-1.6 + dx, -4.2 + dx * 0.4]], p.topLit, p.shade, p.edge, 0.42);
    plateGrad(ctx, [[5.4 + dx, 0.8 + dx * 0.4], [5.4 + dx, -15.8 + dx * 0.4], [7.6 + dx, -15.8 + dx * 0.4], [7.6 + dx, 0.8 + dx * 0.4]], p.hi, p.shade, p.edge, 0.42);
    plateGrad(ctx, [[-4.4 + dx, -21.0 + dx * 0.4], [-1.0 + dx, -22.2 + dx * 0.4], [8.4 + dx, -16.8 + dx * 0.4], [5.0 + dx, -15.6 + dx * 0.4]], p.hi, p.mid, p.edge, 0.46);
  }
  // 龙门中央沿斜梁滑动的金色滑车 + 扫描全息焊束
  const tx = slide;
  const ty = slide * 0.52;
  poly(ctx, [[0.8 + tx, -18.2 + ty], [4.6 + tx, -16.2 + ty], [4.6 + tx, -13.8 + ty], [0.8 + tx, -15.8 + ty]], p.goldLit, p.edge, 0.42);
  ctx.save();
  ctx.globalAlpha = weldPulse;
  seg(ctx, 2.8 + tx, -14.0 + ty, 2.8 + tx, -6.2 + ty, p.cyan, 0.85);
  ctx.fillStyle = p.cyanCore;
  ctx.beginPath();
  ctx.arc(2.8 + tx, -5.8 + ty, 1.35 * (0.85 + 0.3 * weldPulse), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/* ============================================================================
 * 3. 战区指挥车坞（armor_cmd · +60 供电 & 视野 4 · 建筑）
 *    重装甲指挥堡 + 匀速往复扫描相控阵雷达 + 脉动全息战区穹顶
 * ============================================================================ */
function paintArmorCmd(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const p = getPal(opts.dim);
  const idle = opts.idle;
  const radarPan = idle ? Math.sin(idle.wheel * 1.4) * 0.14 : 0;
  const domePulse = idle ? 0.5 + 0.5 * Math.sin(idle.wheel * 3.0) : 0;
  poly(ctx, [[-13.4, 1.4], [2.4, -6.2], [15.2, 1.2], [0.8, 7.2]], 'rgba(14, 20, 28, 0.36)');

  plateGrad(ctx, [[-13.0, 0.0], [0.0, -6.4], [13.0, 0.0], [0.0, 6.0]], p.topLit, p.deep, p.edge, 0.54);
  plateGrad(ctx, [[-10.4, 0.6], [-10.4, -7.8], [0.4, -2.4], [0.4, 5.4]], p.hi, p.shade, p.edge, 0.48);
  plateGrad(ctx, [[0.4, 5.4], [0.4, -2.4], [10.4, -7.4], [10.4, 0.4]], p.mid, p.deep, p.edge, 0.48);
  plateGrad(ctx, [[-10.4, -7.8], [0.0, -12.8], [10.4, -7.4], [0.4, -2.4]], p.hi, p.topLit, p.edge, 0.46);
  poly(ctx, [[-9.6, -4.4], [-0.4, 0.2], [-0.4, 1.8], [-9.6, -2.8]], pal.lit);
  poly(ctx, [[1.4, -0.4], [9.2, -4.2], [9.2, -2.6], [1.4, 1.2]], p.cyan);

  // 顶置发光青蓝全息战区穹顶（带全息扫描微环）
  ctx.beginPath();
  ctx.ellipse(-2.0, -8.4, 4.2, 2.2, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = p.cyanSoft;
  ctx.fill();
  ctx.strokeStyle = p.cyan;
  ctx.lineWidth = 0.55;
  ctx.stroke();
  if (idle) {
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.5 * domePulse;
    ctx.strokeStyle = p.cyanCore;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.ellipse(-2.0, -8.5 - domePulse * 1.6, 3.6 * (1 - domePulse * 0.35), 1.3 * (1 - domePulse * 0.35), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 右后方高耸八角相控阵雷达塔（匀速摆扫！）
  plateGrad(ctx, [[2.0, -9.2], [5.4, -9.2], [4.8, -18.2], [2.6, -18.2]], p.gunLit, p.gunDark, p.edge, 0.4);
  ctx.save();
  ctx.translate(3.7, -19.2);
  ctx.rotate(radarPan);
  ctx.translate(-3.7, 19.2);
  plateGrad(ctx, [[-2.6, -21.2], [7.2, -24.4], [8.8, -17.8], [-1.0, -14.8]], p.hi, p.shade, p.edge, 0.46);
  poly(ctx, [[-1.4, -20.2], [6.4, -22.8], [7.6, -18.4], [-0.2, -16.0]], p.gunDeep);
  seg(ctx, -0.2, -19.2, 6.2, -21.4, p.cyan, 0.55);
  seg(ctx, 0.4, -17.4, 6.8, -19.6, p.cyan, 0.55);
  ctx.restore();
}

/* ============================================================================
 * 4. 元素铸造局（armor_forge8 · 山地 120 经济单位）
 *    次世代聚变分子熔炼履带车（脉动熔炉芯 + 俯仰分子萃取机械臂 + 行军微震）
 * ============================================================================ */
function paintArmorForge8(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const p = getPal(opts.dim);
  const idle = opts.idle;
  const march = opts.march;
  const strike = opts.pose?.joints?.front.strike ?? 0;
  const bob = march ? Math.sin(march.front.phase * 2) * march.front.weight * 0.45 : idle ? idle.breath * 0.25 : 0;
  const armDip = idle ? Math.sin(idle.wheel * 2.2) * 0.85 : -strike * 2.2;
  const corePulse = idle ? 0.78 + 0.22 * Math.sin(idle.wheel * 3.6) : 1;
  ctx.save();
  ctx.scale(opts.facing, 1);

  poly(ctx, [[-12.2, 1.4], [1.6, -4.2], [13.4, 1.2], [0.2, 5.4]], 'rgba(14, 20, 28, 0.34)');
  plateGrad(ctx, [[-11.4, 0.2], [9.8, 0.2], [11.6, 3.2], [-10.2, 3.2]], p.gunLit, p.gunDeep, p.edge, 0.44);
  seg(ctx, -9.6, 2.8, 10.4, 2.8, p.cyan, 0.48);

  ctx.save();
  ctx.translate(0, bob);

  plateGrad(ctx, [[-11.0, -7.8], [5.8, -8.2], [11.4, -2.6], [10.4, 0.6], [-11.2, 0.4]], p.hi, p.shade, p.edge, 0.46);
  poly(ctx, [[-9.8, -3.2], [8.8, -3.0], [8.6, -1.4], [-9.6, -1.6]], pal.lit);
  poly(ctx, [[4.8, -6.8], [9.6, -3.6], [8.6, -2.6], [4.4, -5.2]], p.cyan);

  // 标志性车背发光聚变元素熔炼筒（金光呼吸脉动！）
  plateGrad(ctx, [[-9.8, -13.6], [2.4, -13.8], [2.8, -7.6], [-9.4, -7.4]], p.topLit, p.deep, p.edge, 0.44);
  poly(ctx, [[-8.2, -12.4], [0.8, -12.6], [1.0, -8.8], [-8.0, -8.6]], p.gunDeep);
  ctx.save();
  ctx.globalAlpha = corePulse;
  seg(ctx, -7.2, -10.8, 0.0, -10.8, p.goldLit, 1.35);
  seg(ctx, -6.8, -10.8, -0.4, -10.8, '#fff7cc', 0.45);
  ctx.restore();
  // 顶置重工双节分子萃取机械臂（轻幅作业俯仰 + 喷头青光脉动）
  const tipX = 10.6 + strike * 1.8;
  const tipY = -11.6 + armDip;
  seg(ctx, 1.2, -11.4, 5.6, -15.4 + armDip * 0.35, p.gunLit, 1.45);
  ctx.beginPath();
  ctx.arc(5.6, -15.4 + armDip * 0.35, 1.05, 0, Math.PI * 2);
  ctx.fillStyle = p.gunDark;
  ctx.fill();
  seg(ctx, 5.6, -15.4 + armDip * 0.35, tipX, tipY, p.steelHi, 1.15);
  poly(ctx, [[tipX - 0.8, tipY - 0.8], [tipX + 1.8, tipY + 0.4], [tipX + 0.8, tipY + 2.0], [tipX - 1.4, tipY + 0.8]], p.gunDark, p.edge, 0.35);
  ctx.fillStyle = p.cyan;
  ctx.beginPath();
  ctx.arc(tipX + 1.2, tipY + 1.2, 0.9 * (0.85 + 0.25 * corePulse), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

/* ============================================================================
 * 5. 合成食品局（armor_food8 · 平原 116 经济单位）
 *    珠光钛流动生物合成车（双翠绿生态穹顶光合波纹 + 行军平稳起伏）
 * ============================================================================ */
function paintArmorFood8(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const p = getPal(opts.dim);
  const idle = opts.idle;
  const march = opts.march;
  const bob = march ? Math.sin(march.front.phase * 2) * march.front.weight * 0.45 : idle ? idle.breath * 0.22 : 0;
  const bioPhase = idle ? idle.wheel * 2.8 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  poly(ctx, [[-12.0, 1.4], [1.6, -4.2], [13.2, 1.2], [0.2, 5.4]], 'rgba(14, 20, 28, 0.34)');
  plateGrad(ctx, [[-11.2, 0.2], [9.8, 0.2], [11.4, 3.0], [-10.0, 3.0]], p.gunLit, p.gunDeep, p.edge, 0.44);
  seg(ctx, -9.2, 2.6, 10.2, 2.6, p.bioLit, 0.46);

  ctx.save();
  ctx.translate(0, bob);

  plateGrad(ctx, [[-10.8, -6.8], [6.4, -7.2], [11.6, -2.2], [10.4, 0.6], [-11.0, 0.4]], p.hi, p.shade, p.edge, 0.46);
  poly(ctx, [[-9.6, -2.8], [9.0, -2.6], [8.8, -1.2], [-9.4, -1.4]], pal.lit);
  poly(ctx, [[5.6, -6.0], [10.0, -3.2], [9.0, -2.2], [5.2, -4.6]], p.cyan);

  // 标志性双发光翠绿生物合成生态穹顶（内部柔和生物光合呼吸！）
  for (const [idx, bx] of ([-6.4, -0.2] as const).entries()) {
    ctx.beginPath();
    ctx.ellipse(bx, -6.8, 3.4, 4.4, 0, Math.PI, Math.PI * 2);
    const bg = ctx.createLinearGradient(bx - 3, -11, bx + 3, -6);
    bg.addColorStop(0, p.bioLit);
    bg.addColorStop(1, p.bioMid);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = p.edge;
    ctx.lineWidth = 0.42;
    ctx.stroke();
    seg(ctx, bx - 1.4, -10.2, bx - 1.4, -7.0, 'rgba(230, 255, 244, 0.55)', 0.5);
    if (idle) {
      const glowAlpha = 0.22 + 0.28 * (0.5 + 0.5 * Math.sin(bioPhase + idx * 1.8));
      ctx.fillStyle = `rgba(210, 255, 232, ${glowAlpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(bx, -8.2, 2.1, 1.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  ctx.restore();
}

/* ============================================================================
 * 6. 重装无人机（armor_drone2 · 召唤重装空军）
 *    双机编队后掠三角翼重装聚变突击无人机（平滑反相悬停 + 脉动等离子尾焰 + 俯冲行军 + 双脉冲后坐）
 * ============================================================================ */
function paintArmorDrone2(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const p = getPal(opts.dim);
  const idle = opts.idle;
  const march = opts.march;
  const recoil = opts.pose?.joints?.front.strike ?? 0;
  const phase = idle ? idle.wheel * 2.4 : march ? march.front.phase * 1.3 : 0;
  const tilt = march ? march.front.weight * 0.14 : 0;
  const flameBoost = idle || march || recoil ? 0.92 + 0.18 * Math.sin(phase * 4.5) + (march?.front.weight ?? 0) * 0.4 : 1;
  ctx.save();
  ctx.scale(opts.facing, 1);

  ctx.fillStyle = 'rgba(14, 22, 32, 0.24)';
  ctx.beginPath();
  ctx.ellipse(0, 1.0, 8.8, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();

  const drawDeltaDrone = (ox: number, oy: number, sc: number): void => {
    ctx.save();
    ctx.translate(ox - recoil * 1.2, oy);
    if (tilt) ctx.rotate(tilt);
    ctx.scale(sc, sc);
    plateGrad(ctx, [[-6.8, -1.6], [1.4, -4.2], [7.2, -0.2], [2.4, 2.8], [-5.2, 2.2]], p.hi, p.shade, p.edge, 0.42);
    poly(ctx, [[-3.6, -1.6], [2.6, -2.4], [3.6, -0.8], [-2.6, 0.2]], pal.lit);
    ctx.fillStyle = p.cyan;
    ctx.beginPath();
    ctx.arc(4.8, -0.2, 1.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.cyanCore;
    ctx.beginPath();
    ctx.arc(4.6, -0.3, 0.45, 0, Math.PI * 2);
    ctx.fill();
    seg(ctx, 1.2, 1.8, 6.8, 2.4, p.gunDark, 0.9);
    seg(ctx, 2.4, 1.8, 6.6, 2.3, p.cyan, 0.3);
    // 尾部蓝白等离子推进尾焰（动态脉动加力！）
    poly(ctx, [[-6.2, 0.0], [-6.2 - 4.6 * flameBoost, 0.6], [-5.8, 1.5]], p.cyanSoft);
    poly(ctx, [[-6.0, 0.3], [-6.0 - 2.8 * flameBoost, 0.7], [-5.8, 1.1]], p.cyan);
    ctx.restore();
  };

  drawDeltaDrone(-4.2, -11.4 + (phase ? Math.sin(phase) * 0.85 : 0), 0.82);
  drawDeltaDrone(3.0, -5.8 + (phase ? Math.cos(phase + 0.7) * 0.85 : 0), 1.0);

  ctx.restore();
}

export const E8_SUPPORT_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  armor_fusion: { paint: paintArmorFusion, ringRx: 14.0, ringRy: 6.2, barY: 6.8, hitTop: 28 },
  armor_yard: { paint: paintArmorYard, ringRx: 14.2, ringRy: 6.2, barY: 6.8, hitTop: 28 },
  armor_cmd: { paint: paintArmorCmd, ringRx: 13.6, ringRy: 6.0, barY: 6.6, hitTop: 27 },
  armor_forge8: { paint: paintArmorForge8, ringRx: 13.4, ringRy: 5.6, barY: 6.2, hitTop: 22 },
  armor_food8: { paint: paintArmorFood8, ringRx: 13.4, ringRy: 5.6, barY: 6.2, hitTop: 22 },
  armor_drone2: { paint: paintArmorDrone2, ringRx: 11.4, ringRy: 4.8, barY: 5.6, hitTop: 22 },
};
