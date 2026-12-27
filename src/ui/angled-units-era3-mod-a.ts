import { settle, flutter } from './idle.ts';
import { hasGroundProjection } from './combat-reaction.ts';
/**
 * 时代军备（`era-arms`）· 时代 3（火器时代）前半部分（7 个舰炮/火箭/棱堡/骑兵单位）：
 * 风帆战列舰、攻城加农炮、长管炮、康格里夫火箭、星形棱堡、胸甲骑兵、法国龙骑兵。
 *
 * 严格独立于原版 `angled-units-era3.ts`，共享同源冷灰花岗岩 + 铸铁黄铜火炮 + 白色斜十字背带色板。
 */
import { walkingLegs, type Step } from './march.ts';
import { hinge, type JointPose } from './combat-joints.ts';
import { horseLeg, mount, pivotGun, shoulder, vessel } from './combat-powder.ts';

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';

export interface GunpowderModMat {
  edge: string;
  steelLit: string;
  steelMid: string;
  steelShade: string;
  ironDark: string;
  ironMid: string;
  brassLit: string;
  brassMid: string;
  graniteTop: string;
  graniteLit: string;
  graniteMid: string;
  graniteShade: string;
  clothLit: string;
  clothMid: string;
  clothShade: string;
  greenLit: string;
  greenMid: string;
  greenDark: string;
  leatherLit: string;
  leatherMid: string;
  leatherDark: string;
  skinLit: string;
  skinShade: string;
  woodLit: string;
  woodMid: string;
  woodDark: string;
  horseLit: string;
  horseMid: string;
  horseShade: string;
  earthLit: string;
  earthMid: string;
  earthDark: string;
}

export function getGunpowderModMat(dim: boolean): GunpowderModMat {
  return {
    edge: dim ? 'rgba(38, 38, 36, 0.64)' : 'rgba(28, 30, 32, 0.78)',
    steelLit: dim ? '#bfc5c9' : '#e2e8ed',
    steelMid: dim ? '#969da3' : '#a8b4be',
    steelShade: dim ? '#697076' : '#687684',
    ironDark: dim ? '#3f4246' : '#2b3138',
    ironMid: dim ? '#595d62' : '#4a535e',
    brassLit: dim ? '#c7c0ad' : '#e8ca74',
    brassMid: dim ? '#9f9887' : '#ba9744',
    graniteTop: dim ? '#b4babf' : '#c6cfd6',
    graniteLit: dim ? '#9ba2a8' : '#a6b2bc',
    graniteMid: dim ? '#848b91' : '#8b97a2',
    graniteShade: dim ? '#686e73' : '#697682',
    clothLit: dim ? '#d4d1c9' : '#f4f0e4',
    clothMid: dim ? '#b3afa7' : '#d4ccb8',
    clothShade: dim ? '#87837c' : '#9c9484',
    greenLit: dim ? '#7d8a7e' : '#507d56',
    greenMid: dim ? '#616c62' : '#355c3c',
    greenDark: dim ? '#464f47' : '#213c26',
    leatherLit: dim ? '#857f77' : '#7e5a39',
    leatherMid: dim ? '#66615a' : '#593d24',
    leatherDark: dim ? '#46433e' : '#382515',
    skinLit: dim ? '#c9bfb2' : '#e6be96',
    skinShade: dim ? '#a3998d' : '#bc8f66',
    woodLit: dim ? '#9a9285' : '#a87d4c',
    woodMid: dim ? '#7b7368' : '#7d5a34',
    woodDark: dim ? '#554f47' : '#4e351e',
    horseLit: dim ? '#8c8882' : '#75553d',
    horseMid: dim ? '#6e6a65' : '#563d2a',
    horseShade: dim ? '#4d4a46' : '#382618',
    earthLit: dim ? '#a89f90' : '#b89f78',
    earthMid: dim ? '#8a8276' : '#937b56',
    earthDark: dim ? '#666057' : '#665438',
  };
}

export function gpoly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  fill: string,
  stroke?: string,
  lw = 0.58,
): void {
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

export function gseg(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stroke: string,
  lw: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.stroke();
}

export function gshadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, alpha = 0.34): void {
  if (hasGroundProjection(ctx)) return;
  ctx.fillStyle = `rgba(24, 24, 22, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0.1, 0, Math.PI * 2);
  ctx.fill();
}

export function drawArtilleryWheel(ctx: CanvasRenderingContext2D, m: GunpowderModMat, cx: number, cy: number, r: number, travel = 0): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(40, 32, 24, 0.25)';
  ctx.fill();
  ctx.strokeStyle = m.ironDark;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = m.woodMid;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4 + travel / r;
    gseg(ctx, cx - Math.cos(a) * (r - 0.7), cy - Math.sin(a) * (r - 0.7), cx + Math.cos(a) * (r - 0.7), cy + Math.sin(a) * (r - 0.7), m.woodLit, 0.7);
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 1.35, 0, Math.PI * 2);
  ctx.fillStyle = m.brassLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.4;
  ctx.stroke();
}

function drawGunnerCrew(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, m: GunpowderModMat, x: number, y: number, step?: Step): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(0.86, 0.86);
  if (step) walkingLegs(ctx, step, m.edge, m.clothLit, m.clothMid, m.ironDark);
  else {
    gpoly(ctx, [[-2.0, -7.8], [-0.4, -7.8], [-1.4, -0.2], [-3.0, -0.2]], m.clothMid, m.edge, 0.44);
    gpoly(ctx, [[0.4, -7.8], [2.0, -7.8], [2.8, -0.2], [1.2, -0.2]], m.clothLit, m.edge, 0.44);
  }
  gpoly(ctx, [[-2.6, -15.0], [2.6, -14.8], [2.4, -7.6], [-2.6, -7.8]], pal.mid, m.edge, 0.48);
  gseg(ctx, -2.0, -14.6, 2.0, -8.2, m.clothLit, 0.85);
  gseg(ctx, 2.0, -14.6, -2.0, -8.2, m.clothLit, 0.85);
  gpoly(ctx, [[-1.3, -17.8], [1.3, -17.8], [1.3, -15.0], [-1.3, -15.0]], m.skinLit, m.edge, 0.42);
  // 三角军帽
  gpoly(ctx, [[-3.2, -17.8], [3.2, -17.8], [1.8, -20.2], [-1.8, -20.2]], m.ironDark, m.brassLit, 0.45);
  ctx.restore();
}

/* =========================================================================
   3-1. 风帆战列舰（gp_shipofline · 205 金 · 水面单位 · 三层炮甲板 + 三桅白帆）
   ========================================================================= */
export function paintGpShipOfLine(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGunpowderModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 水面双层涟漪（水面单位专用）
  ctx.beginPath();
  ctx.ellipse(0, 2.0, 18.2, 5.6, 0, 0, Math.PI * 2);
  ctx.strokeStyle = opts.selected ? '#1f6c96' : opts.target ? '#c4322b' : 'rgba(240, 248, 252, 0.62)';
  ctx.lineWidth = opts.selected || opts.target ? 1.8 : 1.0;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, 1.6, 15.6, 4.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(18, 42, 58, 0.36)';
  ctx.fill();
  ctx.strokeStyle = pal.ring;
  ctx.lineWidth = 0.9;
  ctx.stroke();

  const p = opts.pose?.joints;
  // 三根高耸主/前/后桅杆 + 鼓风三层白方帆 + 舰尾斜桁大旗！
  if (p) vessel(ctx, p);
  const drawMast = (mx: number, topY: number, w1: number, w2: number) => {
    gseg(ctx, mx, -8.8, mx, topY, m.edge, 1.8);
    gseg(ctx, mx, -8.8, mx, topY, m.woodLit, 0.95);
    // 下主帆
    const yBot = -11.4;
    const yMid = (topY + yBot) * 0.48;
    gpoly(ctx, [[mx - w1, yMid], [mx + w1, yMid - 0.5], [mx + w1 + 1.4, yBot], [mx - w1 + 0.8, yBot]], m.clothLit, m.edge, 0.45);
    // 上顶帆
    gpoly(ctx, [[mx - w2, topY + 2.2], [mx + w2, topY + 1.8], [mx + w2 + 1.0, yMid - 1.2], [mx - w2 + 0.6, yMid - 1.0]], m.clothLit, m.edge, 0.42);
  };
  if (p) hinge(ctx, 0, -9, 0.05 * p.swing - 0.034 * (p.front.kick + p.back.kick));
  drawMast(-8.4, -27.2, 3.6, 2.5);
  drawMast(-0.2, -33.4, 4.8, 3.4);
  drawMast(8.0, -29.2, 4.0, 2.8);
  // 主桅阵营长三角旗 + 船尾巨幅阵营海军旗
  gpoly(ctx, [[0.0, -33.6], [-7.2, -32.6], [-5.0, -31.2], [0.0, -31.6]], pal.lit, m.edge, 0.36);
  gseg(ctx, -14.8, -12.6, -18.6, -18.2, m.woodLit, 0.9);
  gpoly(ctx, [[-17.8, -18.0], [-23.4, -17.0], [-22.6, -13.8], [-16.6, -15.2]], pal.mid, m.edge, 0.4);
  // 船首斜桅与三角帆
  gseg(ctx, 13.0, -10.2, 20.6, -15.6, m.woodLit, 1.15);
  gpoly(ctx, [[12.6, -22.2], [19.8, -15.4], [13.2, -13.4]], m.clothMid, m.edge, 0.38);
  if (p) ctx.restore();

  // 宏伟高舷风帆战列舰船体（高船尾金雕画廊 + 清晰三层明黄炮甲板带！）
  gpoly(ctx, [
    [-15.6, -13.8], [-9.2, -11.2], [12.4, -11.0], [15.4, -9.6],
    [13.4, 1.0], [-13.4, 1.0],
  ], m.woodDark, m.edge, 0.72);
  // 船尾鎏金窗廊
  gpoly(ctx, [[-15.4, -13.4], [-11.8, -12.2], [-11.6, -6.2], [-14.8, -6.2]], m.brassMid, m.edge, 0.44);
  gpoly(ctx, [[-14.6, -11.6], [-12.4, -11.0], [-12.4, -9.2], [-14.6, -9.8]], m.brassLit);

  // 三层醒目炮甲板带 + 整排可数炮门（一眼认出三层炮舰！）
  for (const py of [-9.4, -6.4, -3.4]) {
    gpoly(ctx, [[-11.8, py - 0.9], [13.2, py - 0.7], [13.0, py + 0.9], [-12.0, py + 0.9]], m.brassLit);
    for (let px = -9.6; px <= 10.8; px += 3.4) {
      ctx.fillStyle = m.ironDark;
      ctx.fillRect(px, py - 0.65, 1.55, 1.25);
      if (p && py < -5) {
        const flash = py < -8 ? p.back.kick : p.front.kick;
        ctx.fillStyle = 'rgba(255,220,122,' + flash + ')';
        ctx.fillRect(px - 0.45, py - 1, 2.6, 2.1);
      }
    }
  }
  // 船舷顶阵营色边条
  gpoly(ctx, [[-15.2, -12.4], [-9.2, -11.2], [12.6, -11.0], [12.6, -9.8], [-9.2, -10.0], [-15.2, -11.2]], pal.mid);
  if (p) ctx.restore();

  ctx.restore();
}

/* =========================================================================
   3-2a. 攻城加农炮（gp_siegecannon · 160 金 · 射程 5 / 攻城大师）
   粗厚短重铸铁攻城大炮 + 厚木四轮重炮架 + 炮弹堆 + 三角帽炮手
   ========================================================================= */
export function paintGpSiegeCannon(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGunpowderModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  gshadow(ctx, 1.0, 1.5, 13.4, 4.2);

  const { kick = 0, turn = 0, brace = 0 } = opts.pose ?? {};
  if (opts.pose) {
    ctx.save();
    ctx.translate(-10.6, 0);
    ctx.rotate(0.12 * brace - 0.25 * kick);
    ctx.translate(10.6, 0);
  }
  // 炮手站于炮尾左后方
  if (opts.idle) { ctx.save(); settle(ctx, -10.6, 0, opts.idle.sway * 0.045); }
  drawGunnerCrew(ctx, pal, m, -10.6, 0.0, opts.march?.back);
  if (opts.idle) ctx.restore();

  if (opts.pose) {
    ctx.restore();
    ctx.save();
    ctx.translate(-1.7 * kick, 0);
  }
  // 远侧重型木轮
  drawArtilleryWheel(ctx, m, -2.0, -4.4, 5.0, opts.march?.travel);

  // 厚重攻城木炮架（阶梯形炮车颊板 + 阵营护板）
  gpoly(ctx, [[-9.6, -1.6], [-4.4, -9.2], [6.4, -9.2], [7.2, -3.2], [-7.4, -0.4]], m.woodMid, m.edge, 0.65);
  gpoly(ctx, [[-8.6, -1.8], [-4.2, -8.8], [5.8, -8.8], [6.0, -5.8], [-6.2, -2.2]], m.woodLit);
  gpoly(ctx, [[-4.0, -7.8], [3.6, -7.8], [3.8, -4.6], [-4.2, -4.6]], pal.mid, m.brassLit, 0.45);

  if (opts.pose) {
    ctx.save();
    ctx.translate(-2, -10);
    ctx.rotate(turn);
    ctx.translate(2 - 1.2 * kick, 10);
  }
  // 粗壮厚重的攻城铸铁大炮管（口粗壁厚，与细长管炮形成鲜明对比！）
  gpoly(ctx, [
    [-4.8, -11.8], [10.4, -14.4], [11.0, -14.8], [11.8, -9.6], [10.8, -9.8], [-4.6, -7.2],
  ], m.ironDark, m.edge, 0.68);
  gpoly(ctx, [[-4.4, -11.4], [10.4, -13.9], [10.6, -12.0], [-4.4, -9.6]], m.ironMid);
  // 炮尾圆球与黄铜加强箍
  ctx.beginPath();
  ctx.arc(-5.6, -9.5, 1.8, 0, Math.PI * 2);
  ctx.fillStyle = m.ironDark;
  ctx.fill();
  for (const bx of [-1.2, 4.4, 9.8]) {
    gseg(ctx, bx, -12.8 - bx * 0.14, bx + 0.6, -8.2 - bx * 0.14, m.brassLit, 1.15);
  }

  if (opts.pose) ctx.restore();
  // 近侧重型铁箍木轮 + 脚边三枚铸铁大炮弹
  drawArtilleryWheel(ctx, m, 1.6, -3.6, 5.4, opts.march?.travel);
  if (opts.pose) ctx.restore();
  for (const [cx, cy] of [[9.4, 0.2], [11.8, 0.2], [10.6, -1.8]] as const) {
    ctx.beginPath();
    ctx.arc(cx, cy, 1.35, 0, Math.PI * 2);
    ctx.fillStyle = m.ironDark;
    ctx.fill();
    ctx.strokeStyle = m.steelMid;
    ctx.lineWidth = 0.35;
    ctx.stroke();
  }

  ctx.restore();
}

/* =========================================================================
   3-2b. 长管炮（gp_culverin · 185 金 · 射程 6 / 破甲 / 攻城大师）
   极修长黄铜铸造野战长管炮（炮管明显比攻城加农炮细长一倍！）+ 大直径轻快野战轮 + 长拖架
   ========================================================================= */
export function paintGpCulverin(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGunpowderModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  const j = opts.pose?.joints?.front;
  gshadow(ctx, 1.4, 1.4, 14.2, 4.0);
  if (j) hinge(ctx, -11.4, -7, 0.16 * j.pull - 0.3 * j.kick);
  if (opts.idle) { ctx.save(); settle(ctx, -11.4, 0, opts.idle.sway * 0.045); }
  drawGunnerCrew(ctx, pal, m, -11.4, 0.0, opts.march?.back);
  if (opts.idle) ctx.restore();
  if (j) ctx.restore();

  if (j) hinge(ctx, 0, -4, -0.045 * j.kick, -2.35 * j.kick);
  // 远侧高大野战炮轮
  if (j) hinge(ctx, -1.2, -5.2, -0.4 * j.kick);
  drawArtilleryWheel(ctx, m, -1.2, -5.2, 5.8, opts.march?.travel);
  if (j) ctx.restore();

  // 修长野战拖架尾木 + 阵营铭牌
  gpoly(ctx, [[-11.8, 0.4], [-1.2, -9.6], [3.6, -9.4], [-9.2, 1.0]], m.woodMid, m.edge, 0.62);
  gpoly(ctx, [[-6.8, -4.4], [-2.2, -8.2], [-0.4, -6.6], [-5.2, -2.8]], pal.lit, m.edge, 0.42);

  // 标志性超长修长黄铜长管炮身（从 -4.4 一直伸到 +18.2，一眼识别射程 6 远程长管炮！）
  if (j) pivotGun(ctx, j, -3.4, -10, 0.11, 1.4);
  gpoly(ctx, [
    [-4.6, -11.0], [17.4, -16.8], [18.2, -17.2], [18.8, -14.2], [17.8, -14.2], [-4.2, -8.0],
  ], m.brassMid, m.edge, 0.62);
  gpoly(ctx, [[-4.4, -10.7], [17.6, -16.4], [17.8, -15.2], [-4.3, -9.5]], m.brassLit);
  // 炮管环箍
  for (const t of [0.15, 0.45, 0.78]) {
    const px = -4.4 + t * 22.0;
    const py = -9.5 - t * 6.0;
    gseg(ctx, px - 0.3, py - 1.5, px + 0.4, py + 1.5, m.ironDark, 0.9);
  }
  if (j) ctx.restore();

  // 近侧高大辐条野战炮轮
  if (j) hinge(ctx, 2.2, -4.4, -0.38 * j.kick);
  drawArtilleryWheel(ctx, m, 2.2, -4.4, 6.2, opts.march?.travel);
  if (j) ctx.restore();
  if (j) ctx.restore();

  ctx.restore();
}

/* =========================================================================
   3-3. 康格里夫火箭（gp_rocket · 150 金 · 射程 5）
   斜立高仰角木制发射架 + 三枚带超长导木尾杆的铁壳火箭 + 点火橘黄尾焰 + 火箭兵
   ========================================================================= */
export function paintGpRocket(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGunpowderModMat(opts.dim);
  const flame = opts.dim ? '#d6be96' : '#ff9a2e';
  const flameCore = opts.dim ? '#ebe5d0' : '#fff6b0';
  ctx.save();
  ctx.scale(opts.facing, 1);

  const p = opts.pose?.joints;
  const j = p?.front;
  gshadow(ctx, 0.8, 1.4, 12.6, 4.0);
  if (j) hinge(ctx, -10.8, -7, 0.12 * j.pull - 0.29 * j.kick);
  if (opts.idle) { ctx.save(); settle(ctx, -10.8, 0, opts.idle.sway * 0.045); }
  drawGunnerCrew(ctx, pal, m, -10.8, 0.0, opts.march?.back);
  if (opts.idle) ctx.restore();
  if (j) ctx.restore();

  if (p) hinge(ctx, -2, -5, -0.045 * (p.front.kick + p.back.kick));
  // 发射架三角支腿（高仰角三脚木架！）
  gseg(ctx, -4.2, 0.8, 3.4, -15.6, m.edge, 2.2);
  gseg(ctx, -4.2, 0.8, 3.4, -15.6, m.woodDark, 1.25);
  gseg(ctx, 8.8, 0.8, 3.4, -15.6, m.edge, 2.4);
  gseg(ctx, 8.8, 0.8, 3.4, -15.6, m.woodLit, 1.35);
  gseg(ctx, 1.6, 1.2, 3.4, -15.6, m.woodMid, 1.3);
  // 阵营色发射箱护板
  gpoly(ctx, [[-1.4, -13.2], [7.2, -19.2], [8.8, -16.8], [0.2, -10.8]], pal.mid, m.brassLit, 0.55);
  gpoly(ctx, [[-1.0, -13.0], [3.6, -16.2], [4.4, -14.8], [0.0, -11.6]], pal.lit);

  // 三枚并排带超长木尾杆的康格里夫火箭（特征剪影！）
  for (let i = 0; i < 3; i++) {
      if (p && ((i === 0 && p.back.empty) || (i === 2 && p.front.empty))) continue;
    const ox = i * 1.8 - 1.2;
    const oy = i * 1.4 - 1.4;
    // 超长后拖木尾稳定杆
    gseg(ctx, -8.2 + ox, -4.8 + oy, 8.8 + ox, -18.8 + oy, m.woodLit, 0.9);
    // 铁壳圆柱战斗部 + 尖锥弹头
    gseg(ctx, 5.4 + ox, -16.0 + oy, 11.4 + ox, -21.0 + oy, m.edge, 3.0);
    gseg(ctx, 5.4 + ox, -16.0 + oy, 11.4 + ox, -21.0 + oy, m.steelLit, 1.8);
    gpoly(ctx, [
      [10.6 + ox, -21.6 + oy], [13.8 + ox, -23.0 + oy], [12.0 + ox, -19.8 + oy],
    ], m.brassLit, m.edge, 0.38);
  }

  // 顶部主火箭正在喷射的炽热尾焰与白烟！
  if (!p || p.back.release > 0.55) {
    gpoly(ctx, [[3.6, -17.0], [-4.8, -11.2], [-0.4, -12.4], [-3.2, -8.8], [5.0, -15.4]], flame);
    gpoly(ctx, [[4.0, -16.6], [-0.8, -13.0], [4.6, -15.8]], flameCore);
  }

if (p) ctx.restore();
  ctx.restore();
}

/* =========================================================================
   3-4. 棱堡（gp_bastion · 200 金 · 11甲 / 射程 4 · 建筑）
   经典火器时代五角星形棱堡（Trace Italienne）：冷灰花岗岩锐角斜坡星墙 + 胸墙双加农炮 + 阵营旗
   ========================================================================= */
export function paintGpBastion(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGunpowderModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 星形外阴影
  gpoly(ctx, [[-14.6, 1.2], [0.0, -6.2], [15.4, 1.6], [10.6, 6.2], [0.0, 7.6], [-10.8, 5.8]], 'rgba(24, 24, 22, 0.34)');

  // 1. 标志性五角星尖棱外墙（3/4 俯视清晰呈现棱堡的锋利突出三角尖角！）
  // 左前锐角墙面（西北受光）
  gpoly(ctx, [[-14.4, -2.0], [-12.2, -12.2], [0.0, -6.4], [0.0, 5.6], [-9.2, 2.8]], m.graniteLit, m.edge, 0.68);
  // 右前锐角墙面（东南背光）
  gpoly(ctx, [[0.0, -6.4], [12.2, -12.2], [14.4, -2.0], [9.2, 2.8], [0.0, 5.6]], m.graniteShade, m.edge, 0.68);
  // 左右后翼折角立面
  gpoly(ctx, [[-12.2, -12.2], [-6.4, -19.2], [-6.4, -14.2], [-14.4, -2.0]], m.graniteMid, m.edge, 0.56);
  gpoly(ctx, [[12.2, -12.2], [6.4, -19.2], [6.4, -14.2], [14.4, -2.0]], m.graniteShade, m.edge, 0.56);

  // 2. 五角星形宽阔顶面炮台（冷灰花岗岩顶边 + 内部夯土缓坡中心）
  gpoly(ctx, [
    [0.0, -21.8], [6.4, -17.6], [12.4, -12.4], [6.8, -8.8], [0.0, -5.8],
    [-6.8, -8.8], [-12.4, -12.4], [-6.4, -17.6],
  ], m.graniteTop, m.edge, 0.64);
  // 内凹土台炮位
  gpoly(ctx, [
    [0.0, -19.2], [8.8, -12.4], [0.0, -8.4], [-8.8, -12.4],
  ], m.earthMid, m.graniteShade, 0.5);

  const j = opts.pose?.joints?.front;
  // 3. 棱堡双翼伸出的黑铁要塞加农炮（体现 11甲 + 射程 4 火力！）
  if (j && opts.pose?.side === -1) pivotGun(ctx, j, -4.2, -11.4, 0.14, -1.7);
  gseg(ctx, -4.2, -11.4, -10.8, -14.6, m.ironDark, 2.3);
  if (j && opts.pose?.side === -1) ctx.restore();
  if (j && opts.pose?.side === 1) pivotGun(ctx, j, 4.2, -11.4, -0.14, 1.7);
  gseg(ctx, 4.2, -11.4, 11.2, -14.6, m.ironDark, 2.3);
  gseg(ctx, 4.4, -11.8, 10.6, -14.8, m.steelMid, 0.65);
  if (j && opts.pose?.side === 1) ctx.restore();

  // 4. 中央石砌弹药库屋顶 + 高耸阵营大旗
  gpoly(ctx, [[-3.6, -12.4], [0.0, -15.6], [3.6, -12.4], [0.0, -10.4]], pal.mid, m.edge, 0.48);
  gseg(ctx, 0.0, -14.6, 0.0, -27.4, m.ironDark, 1.45);
  gpoly(ctx, flutter(opts.idle, [[0.4, -27.0], [8.0, -25.4], [6.4, -23.4], [8.0, -21.8], [0.4, -22.4]]), pal.lit, m.edge, 0.44);

  ctx.restore();
}

/* =========================================================================
   3-7a. 胸甲骑兵（gp_cuirassier · 185 金 · 7甲 / 30攻 / 移速 4）
   亮钢重胸甲 + 马鬃高冠黄铜盔 + 挥舞直刃重骑兵宽剑（Pallasch）+ 高大战马
   ========================================================================= */
function drawGpHorse(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, m: GunpowderModMat, p?: JointPose, nod = 0): void {
  gshadow(ctx, 1.0, 1.2, 11.8, 3.8, 0.34);
  if (p) hinge(ctx, -9, -10, 0.25 * p.swing);
  if (p) mount(ctx, p);
  gpoly(ctx, [[-9.4, -10.8], [-14.2, -9.2], [-14.8, -5.4], [-11.8, -6.6], [-9.8, -9.0]], m.horseShade, m.edge, 0.46);
  if (p) ctx.restore();
  if (p) horseLeg(ctx, p, 0);
  gpoly(ctx, [[-8.0, -6.0], [-6.2, -6.0], [-8.8, -0.6], [-10.0, -1.0]], m.horseShade, m.edge, 0.48);
  if (p) ctx.restore();
  if (p) horseLeg(ctx, p, 1);
  gpoly(ctx, [[4.2, -6.0], [6.0, -6.0], [9.6, -1.8], [8.0, -0.8]], m.horseShade, m.edge, 0.48);
  if (p) ctx.restore();
  gpoly(ctx, [[-9.6, -11.6], [-2.2, -12.4], [5.8, -11.8], [8.8, -9.2], [7.4, -5.4], [-8.2, -5.4], [-10.0, -8.2]], m.horseMid, m.edge, 0.58);
  gpoly(ctx, [[-9.0, -11.2], [-2.0, -12.0], [4.8, -11.4], [6.6, -9.4], [-8.6, -8.6]], m.horseLit);
  gpoly(ctx, [[-5.6, -12.2], [3.6, -12.0], [3.2, -7.2], [-6.0, -7.4]], pal.mid, m.brassLit, 0.52);
  gpoly(ctx, [[-5.2, -12.0], [-0.6, -11.9], [-0.8, -7.4], [-5.6, -7.5]], pal.lit);
  if (p) horseLeg(ctx, p, 2);
  gpoly(ctx, [[-6.4, -5.6], [-4.4, -5.6], [-5.2, 0.8], [-7.0, 0.8]], m.horseLit, m.edge, 0.5);
  if (p) ctx.restore();
  if (p) horseLeg(ctx, p, 3);
  gpoly(ctx, [[5.0, -5.8], [7.0, -5.8], [10.4, -2.2], [8.8, -0.8], [7.2, 0.8], [5.6, 0.6], [6.8, -2.2]], m.horseLit, m.edge, 0.5);
  if (p) ctx.restore();
  if (nod) { ctx.save(); settle(ctx, 5, -11, nod); }
  if (p) hinge(ctx, 5, -11, -0.16 * p.swing + 0.1 * p.front.kick + (p.collapse ?? 0));
  gpoly(ctx, [[4.6, -11.6], [7.6, -18.0], [10.8, -17.4], [9.2, -10.2]], m.horseLit, m.edge, 0.52);
  gpoly(ctx, [[7.6, -18.0], [10.8, -17.6], [13.2, -14.0], [11.6, -12.8], [8.4, -14.8]], m.horseMid, m.edge, 0.5);
  if (p) ctx.restore();
  if (nod) ctx.restore();
  if (p) ctx.restore();
}

export function paintGpCuirassier(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGunpowderModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  const p = opts.pose?.joints;
  const j = p?.front;
  drawGpHorse(ctx, pal, m, p, (opts.idle?.nod ?? 0) * 0.21);
  if (opts.idle) settle(ctx, 0, -11, 0.05 * opts.idle.breath);

  if (j) hinge(ctx, 0, -11, 0.23 * j.strike - 0.18 * j.load - 1.52 * (p?.collapse ?? 0));
  if (p) mount(ctx, p);
  // 白马裤骑靴 + 醒目闪亮整块镜钢胸甲（Cuirass，与龙骑兵最大区分！）
  gpoly(ctx, [[-2.0, -12.4], [1.2, -12.2], [1.6, -6.6], [-1.0, -6.6]], m.clothLit, m.edge, 0.45);
  gpoly(ctx, [[-3.2, -19.6], [2.8, -19.2], [2.4, -11.8], [-3.0, -12.0]], m.steelMid, m.edge, 0.58);
  gpoly(ctx, [[-2.8, -19.2], [0.6, -19.0], [0.4, -12.2], [-2.7, -12.3]], m.steelLit);
  // 阵营肩章
  gpoly(ctx, [[-3.6, -19.8], [2.8, -19.4], [2.6, -17.6], [-3.4, -18.0]], pal.lit, m.brassLit, 0.42);
  // 高冠黄铜钢盔 + 飘逸长黑马鬃
  gpoly(ctx, [[-1.3, -21.2], [1.5, -21.2], [1.4, -19.2], [-1.3, -19.2]], m.skinLit, m.edge, 0.42);
  gpoly(ctx, [[-2.2, -21.4], [-1.4, -24.2], [0.6, -24.6], [2.2, -22.2], [2.0, -21.0]], m.steelLit, m.brassLit, 0.48);
  ctx.beginPath();
  ctx.moveTo(-1.0, -24.4);
  ctx.quadraticCurveTo(-5.4, -24.8, -6.8, -19.8);
  ctx.quadraticCurveTo(-4.4, -21.4, -1.6, -22.6);
  ctx.closePath();
  ctx.fillStyle = m.ironDark;
  ctx.fill();
  // 右手高举冲锋直刃重骑兵长剑
  if (j) gseg(ctx, 1.8, -17.8, 2 + 2.8 * j.strike, -18 - 1.6 * j.strike, pal.mid, 1.9);
  if (j) hinge(ctx, 2, -18, -1.06 * j.load + (0.71 + 0.52 * j.aim) * j.strike, 2.8 * j.strike, -1.6 * j.strike);
  gpoly(ctx, [[1.8, -18.2], [3.6, -17.8], [6.0, -15.6], [4.6, -14.4]], pal.mid, m.edge, 0.45);
  gseg(ctx, 5.2, -15.0, 15.8, -24.8, m.edge, 2.0);
  gseg(ctx, 5.2, -15.0, 15.8, -24.8, m.steelLit, 1.15);
  gseg(ctx, 3.8, -16.6, 6.8, -13.8, m.brassLit, 1.1);
  if (p) ctx.restore();
  if (j) ctx.restore();
  if (j) ctx.restore();

  ctx.restore();
}

/* =========================================================================
   3-7b. 法国龙骑兵（gp_dragoon · 155 金 · 3甲 / 25攻 / 射程 3 / 移速 4）
   绿衣/阵营常服（无钢胸甲）+ 红羽高冠铜盔 + 马背平端燧发马枪射击
   ========================================================================= */
export function paintGpDragoon(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGunpowderModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  const p = opts.pose?.joints;
  const j = p?.front;
  drawGpHorse(ctx, pal, m, p, (opts.idle?.nod ?? 0) * 0.21);
  if (opts.idle) settle(ctx, 0, -11, 0.05 * opts.idle.breath);

  if (j) hinge(ctx, 0, -11, 0.11 * j.pull - 0.15 * j.kick - 1.52 * (p?.collapse ?? 0));
  if (p) mount(ctx, p);
  // 法国龙骑兵经典深绿礼服上衣 + 白斜十字背带 + 阵营翻领（无钢甲，一眼区分胸甲骑兵！）
  gpoly(ctx, [[-2.0, -12.4], [1.2, -12.2], [1.6, -6.6], [-1.0, -6.6]], m.clothMid, m.edge, 0.45);
  gpoly(ctx, [[-3.0, -19.4], [2.6, -19.0], [2.2, -11.8], [-2.8, -12.0]], m.greenMid, m.edge, 0.54);
  gpoly(ctx, [[-1.0, -19.2], [1.4, -19.0], [1.2, -12.0], [-1.0, -12.2]], pal.lit);
  gseg(ctx, -2.4, -18.8, 1.8, -12.4, m.clothLit, 0.9);
  // 龙骑兵黄铜高冠盔 + 醒目立羽
  gpoly(ctx, [[-1.3, -21.0], [1.5, -21.0], [1.4, -19.0], [-1.3, -19.0]], m.skinLit, m.edge, 0.42);
  gpoly(ctx, [[-2.0, -21.2], [-1.2, -23.8], [0.8, -24.2], [2.2, -22.0], [2.0, -20.8]], m.brassLit, m.edge, 0.48);
  gseg(ctx, -0.4, -23.8, -1.6, -28.0, pal.lit, 1.35);

  // 马背平端长筒燧发卡宾枪（呼应射程 3！）
  if (j) shoulder(ctx, j, -15.4);
  gseg(ctx, 0.6, -15.4, 15.6, -17.6, m.edge, 2.0);
  gseg(ctx, 0.6, -15.4, 7.6, -16.4, m.woodLit, 1.15);
  gseg(ctx, 7.6, -16.4, 15.6, -17.6, m.steelLit, 1.05);
  gpoly(ctx, [[1.6, -17.8], [5.8, -17.0], [5.4, -15.6], [1.2, -16.4]], m.greenLit, m.edge, 0.42);
  if (p) ctx.restore();
  if (j) ctx.restore();
  if (j) ctx.restore();

  ctx.restore();
}
