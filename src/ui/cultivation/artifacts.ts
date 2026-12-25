/**
 * 修真扩展的**法器**：青木剑 / 玄石印 / 寒水镜 / 赤炎珠。
 *
 * ── 这一批是什么 ────────────────────────────────────────────────
 * 它们不是建筑，也不是摆件，而是 `category: 'combat'` 的**战斗单位**——
 * 会自己走、自己打，是"御使的法器"。所以它们的姿态是**悬浮**，而且**朝右**
 * （朝左由 `paintAngledUnit` 的 `scale(facing, 1)` 镜像）。
 *
 * 数值直接决定了四个应该长什么样，别照抄我以前的印象：
 *
 * | 法器 | 移动 | 攻击 | 护甲 | 血 | 射程 | 性格     |
 * |------|------|------|------|-----|------|----------|
 * | 青木剑 |  4   |  18  |  3   | 36  |  3   | 快、脆、锋|
 * | 玄石印 |  2   |  12  |  9   | 52  |  1   | 慢、厚、重|
 * | 寒水镜 |  2   |  16  |  3   | 30  |  4   | 最脆、最远|
 * | 赤炎珠 |  2   |  30  |  3   | 34  |  3   | 高攻、暴烈|
 *
 * 所以：剑要**锐**（细长 + 拖尾），印要**沉**（矮、宽、影子黑），
 * 镜要**薄**（一片、反光），珠要**烈**（外圈火）。
 *
 * ── 三条尺寸规矩（见 docs 第 8 条）──────────────────────────────
 * ① **半格大**：一格是半宽 18.7 / 半高 12.2，法器主体只能占 10~14
 * ② **不要细节**：不画剑脊上的缠绳、不画印章的篆字、不画镜面的纹样——
 *    一格大小画上去就是一团墨点。**整体轮廓能读**就够了
 * ③ **共用一套**：都悬浮（离地 + 下有小影）、都带同色光晕、都朝右。
 *    这样它们才是一"套"法器，而不是四件不相干的东西
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { cultAnim, drawCultFlash, type CultAnim } from '../combat-cultivation.ts';
import { poly, seg, shade } from './parts.ts';
import { getSpiritMat, SPIRIT_EDGE } from './buildings.ts';

const EDGE = SPIRIT_EDGE;

function levitation(
  ctx: CanvasRenderingContext2D,
  o: { hover: number; aura: number; color: string; shadowW: number; shadowA: number; bob?: number; ca?: CultAnim },
): void {
  const bob = o.bob ?? 0;
  const ca = o.ca;
  const shScale = Math.max(0.75, 1 + bob * 0.032);
  const pulse = ca?.active ? 1 + 0.065 * ca.breath + 0.16 * (ca.aim + ca.strike) : 1;

  ctx.beginPath();
  ctx.ellipse(0, 0.6, o.shadowW * shScale, o.shadowW * 0.42 * shScale, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(26, 21, 15, ${o.shadowA})`;
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(0, o.hover, o.aura * pulse, o.aura * 0.82 * pulse, 0, 0, Math.PI * 2);
  ctx.fillStyle = o.color;
  ctx.globalAlpha = 0.13 + (ca?.active ? 0.04 * (0.5 + 0.5 * ca.breath) + 0.08 * ca.strike : 0);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.ellipse(0, o.hover, o.aura * 0.66 * pulse, o.aura * 0.56 * pulse, 0, 0, Math.PI * 2);
  ctx.fillStyle = o.color;
  ctx.globalAlpha = 0.16 + (ca?.active ? 0.05 * (0.5 + 0.5 * ca.breath) + 0.1 * ca.strike : 0);
  ctx.fill();
  ctx.globalAlpha = 1;

  const sw = ca?.active ? ca.sway * 0.55 : 0;
  seg(ctx, -o.shadowW * 0.32, 0.2, -o.shadowW * 0.16 + sw, o.hover + o.aura * 0.4,
    'rgba(190, 232, 222, 0.22)', 0.5);
  seg(ctx, o.shadowW * 0.32, 0.2, o.shadowW * 0.16 - sw, o.hover + o.aura * 0.4,
    'rgba(190, 232, 222, 0.22)', 0.5);
}

/* ═══════════════════════ 1. 青木剑 ═══════════════════════ */

export function paintArtifactWood(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);
  const ca = cultAnim(opts);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  ctx.scale(opts.facing, 1);

  const bob = ca.active ? Math.sin(ca.t * 2.15) * 1.15 : 0;
  const hover = -13.5 + bob;

  const baseBx = 2.4, baseBy = hover + 3.4;
  const baseTx = 13.6, baseTy = hover - 7.4;
  const dx = baseTx - baseBx, dy = baseTy - baseBy;
  const len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len;
  const nx = -uy, ny = ux;
  const thrust = ca.active ? ca.strike * 3.6 - ca.aim * 1.7 + ca.moveW * 1.2 : 0;
  const bx = baseBx + ux * thrust, by = baseBy + uy * thrust;
  const tx = baseTx + ux * thrust, ty = baseTy + uy * thrust;

  const halfW = 2.0;

  levitation(ctx, { hover, aura: 10.5, color: 'rgba(126, 196, 150, 1)', shadowW: 6.2, shadowA: 0.26, bob, ca });

  const trailBoost = ca.active ? 1 + ca.moveW * 0.45 + ca.strike * 0.55 + 0.1 * Math.sin(ca.t * 4.2) : 1;
  for (const [back, off, w, a] of [
    [1.0, 0.0, 2.0, 0.5],
    [0.62, 2.0, 1.4, 0.34],
    [1.5, -1.6, 1.2, 0.26],
  ] as const) {
    const sx = bx - ux * back * 3.0 + nx * off;
    const sy = by - uy * back * 3.0 + ny * off;
    const tLen = 11.0 * trailBoost;
    seg(ctx, sx, sy, sx - ux * tLen + nx * off * 0.4, sy - uy * tLen + ny * off * 0.4,
      `rgba(150, 218, 172, ${a})`, w);
  }

  const taper = 3.2;
  const sx = tx - ux * taper, sy = ty - uy * taper;
  poly(ctx, [
    [tx, ty],
    [sx + nx * halfW, sy + ny * halfW],
    [bx + nx * halfW, by + ny * halfW],
    [bx - nx * halfW, by - ny * halfW],
    [sx - nx * halfW, sy - ny * halfW],
  ], '#a8d8b4', EDGE, 0.55);

  seg(ctx, bx + ux * 0.5, by + uy * 0.5, tx - ux * 0.8, ty - uy * 0.8,
    'rgba(244, 255, 246, 0.92)', 0.65);

  const gx = bx - ux * 1.0, gy = by - uy * 1.0;
  poly(ctx, [
    [gx + nx * 3.6, gy + ny * 3.6],
    [gx + nx * 2.8 + ux * 1.8, gy + ny * 2.8 + uy * 1.8],
    [gx - nx * 2.8 + ux * 1.8, gy - ny * 2.8 + uy * 1.8],
    [gx - nx * 3.6, gy - ny * 3.6],
  ], m.woodMid, EDGE, 0.45);

  const hx0 = gx - ux * 0.6, hy0 = gy - uy * 0.6;
  seg(ctx, hx0, hy0, hx0 - ux * 3.6, hy0 - uy * 3.6, m.woodDark, 1.5);
  ctx.beginPath();
  ctx.ellipse(hx0 - ux * 4.0, hy0 - uy * 4.0, 1.2, 0.85, Math.atan2(uy, ux), 0, Math.PI * 2);
  ctx.fillStyle = m.jadeMid;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.4;
  ctx.stroke();

  if (ca.flash > 0.1) drawCultFlash(ctx, tx, ty, ca, 4.4, 'rgba(110, 232, 168, 0.82)', '#f2fff8');
  ctx.restore();
}

/* ═══════════════════════ 2. 玄石印 ═══════════════════════ */

export function paintArtifactStone(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const ca = cultAnim(opts);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  ctx.scale(opts.facing, 1);

  // 待机厚重慢浮；战斗蓄力高举、出手轰然镇压！
  const bob = ca.active ? Math.sin(ca.t * 1.35) * 0.68 - ca.aim * 4.4 + ca.strike * 7.2 : 0;
  const hover = -10.5 + bob;
  levitation(ctx, { hover, aura: 9.0, color: 'rgba(150, 132, 108, 1)', shadowW: 8.4, shadowA: 0.36, bob, ca });

  const hw = 11.0, hd = 6.9, hh = 6.2;
  // 前左立面
  poly(ctx, [[-hw, hover], [0, hover + hd], [0, hover + hd - hh], [-hw, hover - hh]],
    '#8e8478', EDGE, 0.55);
  // 前右立面
  poly(ctx, [[0, hover + hd], [hw, hover], [hw, hover - hh], [0, hover + hd - hh]],
    '#6f665c', EDGE, 0.55);
  // 顶面
  poly(ctx, [[-hw, hover - hh], [0, hover + hd - hh], [hw, hover - hh], [0, hover - hd - hh]],
    '#a49a8c', EDGE, 0.55);
  poly(ctx, [[-hw, hover - hh], [0, hover + hd - hh], [0, hover - hd - hh]], '#b0a698');

  seg(ctx, -hw + 1.0, hover - 0.6, 0, hover + hd - 0.6, shade('#8e8478', -0.3), 1.0);
  seg(ctx, 0, hover + hd - 0.6, hw - 1.0, hover - 0.6, shade('#6f665c', -0.3), 1.0);

  const ny = hover - hh;
  poly(ctx, [[-3.0, ny], [3.0, ny - 0.8], [2.2, ny - 3.4], [-2.2, ny - 3.4]],
    '#9a9082', EDGE, 0.5);
  poly(ctx, [[-2.2, ny - 3.4], [0, ny - 4.4], [2.2, ny - 3.4], [0, ny - 2.4]],
    '#aa9e8e', EDGE, 0.4);
  for (const sgn of [-1, 1] as const) {
    poly(ctx, [
      [sgn * 1.6, ny - 3.6], [sgn * 2.8, ny - 5.2], [sgn * 0.9, ny - 4.4],
    ], '#8a8072', EDGE, 0.35);
  }

  seg(ctx, -hw + 0.5, hover - hh * 0.45, 0, hover + hd - hh * 0.45, shade('#8e8478', -0.18), 0.6);
  seg(ctx, 0, hover + hd - hh * 0.45, hw - 0.5, hover - hh * 0.45, shade('#6f665c', -0.18), 0.6);

  const dustSpread = ca.active ? 1 + ca.strike * 0.85 : 1;
  ([
    [-3.0, 0.3],
    [1.4, 0.24],
    [4.2, 0.18],
  ] as const).forEach(([dx, a], i) => {
    const ox = ca.active ? Math.sin(ca.t * 1.6 + i * 2.1) * 0.65 : 0;
    ctx.beginPath();
    ctx.ellipse(dx * dustSpread + ox, -1.2, 2.2 * dustSpread, 0.7 * dustSpread, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(140, 120, 96, ${a})`;
    ctx.fill();
  });

  if (ca.active && ca.strike > 0.18) {
    ctx.beginPath();
    ctx.ellipse(0, 0.4, 9.5 + ca.strike * 7.5, 4.2 + ca.strike * 3.2, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(224, 198, 146, ${(0.72 * (1 - ca.strike * 0.35)).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  if (ca.flash > 0.1) drawCultFlash(ctx, 0, 0.2, ca, 5.0, 'rgba(226, 196, 134, 0.78)', '#fff7e4');

  ctx.restore();
}

/* ═══════════════════════ 3. 寒水镜 ═══════════════════════ */

export function paintArtifactWater(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const ca = cultAnim(opts);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  ctx.scale(opts.facing, 1);

  const bob = ca.active ? Math.sin(ca.t * 1.85) * 1.05 : 0;
  const hover = -14.0 + bob;
  levitation(ctx, { hover, aura: 9.6, color: 'rgba(120, 190, 214, 1)', shadowW: 5.4, shadowA: 0.22, bob, ca });

  const rx = 9.6, ry = rx * 0.82;
  const tilt = 0.1 + (ca.active ? ca.sway * 0.045 + ca.aim * 0.08 - ca.strike * 0.12 : 0);

  ctx.beginPath();
  ctx.ellipse(0, hover, rx, ry, tilt, 0, Math.PI * 2);
  ctx.fillStyle = '#4e6b78';
  ctx.fill();
  ctx.strokeStyle = '#2c4450';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, hover, rx * 0.955, ry * 0.955, tilt, Math.PI * 1.05, Math.PI * 1.6);
  ctx.strokeStyle = 'rgba(196, 236, 246, 0.8)';
  ctx.lineWidth = 2.0;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, hover, rx * 0.965, ry * 0.965, tilt, Math.PI * 0.08, Math.PI * 0.62);
  ctx.strokeStyle = 'rgba(32, 58, 70, 0.75)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, hover, rx * 0.78, ry * 0.78, tilt, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(182, 230, 242, 0.96)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, hover, rx * 0.78, ry * 0.78, tilt, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(60, 100, 118, 0.85)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  ctx.save();
  ctx.translate(0, hover);
  ctx.rotate(tilt);
  const a2 = rx * 0.78, b2 = ry * 0.78;
  const shimmer = ca.active ? Math.sin(ca.t * 2.1) * b2 * 0.12 : 0;
  for (const [oy0, w, al] of [[-b2 * 0.42, 3.2, 0.88], [b2 * 0.1, 1.7, 0.46]] as const) {
    const oy = Math.max(-b2 * 0.82, Math.min(b2 * 0.82, oy0 + shimmer));
    const halfW2 = a2 * Math.sqrt(Math.max(0, 1 - (oy / b2) ** 2)) * 0.9;
    seg(ctx, -halfW2, oy, halfW2, oy, `rgba(250, 255, 255, ${al})`, w);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.ellipse(0, hover, 1.4, ry * 0.15, tilt, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(120, 178, 198, 0.9)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(58, 98, 116, 0.7)';
  ctx.lineWidth = 0.45;
  ctx.stroke();

  // 镜光：待机呼吸脉动，施法大幅拉长增亮
  const rayExt = ca.active ? 1 + 0.14 * ca.breath + 0.42 * (ca.aim + ca.strike) : 1;
  seg(ctx, rx * 0.75, hover - ry * 1.1, rx * (0.75 + 0.75 * rayExt), hover - ry * (1.1 + 1.3 * rayExt),
    `rgba(198, 244, 255, ${(0.75 + (ca.active ? 0.2 * ca.strike : 0)).toFixed(3)})`, 1.8 * (ca.active ? 1 + 0.35 * ca.strike : 1));
  seg(ctx, rx * (0.75 + 0.75 * rayExt), hover - ry * (1.1 + 1.3 * rayExt), rx * (0.75 + 1.45 * rayExt), hover - ry * (1.1 + 2.3 * rayExt),
    'rgba(214, 250, 255, 0.35)', 1.1);

  // 镜下流苏随风轻摆
  const tasselDx = -0.8 + (ca.active ? ca.sway * 1.2 - ca.moveW * 1.4 : 0);
  seg(ctx, 0, hover + ry * 0.9, tasselDx, hover + ry * 0.9 + 4.6,
    'rgba(150, 200, 214, 0.75)', 0.8);
  ctx.beginPath();
  ctx.ellipse(tasselDx, hover + ry * 0.9 + 5.0, 0.9, 0.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(160, 210, 224, 0.8)';
  ctx.fill();

  if (ca.flash > 0.1) drawCultFlash(ctx, rx * 0.55, hover - ry * 0.35, ca, 4.8, 'rgba(128, 226, 255, 0.84)', '#f4feff');
  ctx.restore();
}

/* ═══════════════════════ 4. 赤炎珠 ═══════════════════════ */

export function paintArtifactFire(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);
  const ca = cultAnim(opts);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  ctx.scale(opts.facing, 1);

  const bob = ca.active ? Math.sin(ca.t * 2.35) * 1.1 : 0;
  const hover = -13.0 + bob;
  levitation(ctx, { hover, aura: 13.0, color: 'rgba(226, 128, 62, 1)', shadowW: 6.0, shadowA: 0.28, bob, ca });

  const r = 4.4 * (ca.active ? 1 + 0.045 * ca.flicker + 0.14 * ca.aim + 0.18 * ca.strike : 1);
  const haloBoost = ca.active ? 1 + 0.07 * ca.flicker + 0.22 * (ca.aim + ca.strike) : 1;

  const glow = [
    [1.9, 'rgba(246, 158, 74, 0.18)'],
    [1.45, 'rgba(250, 180, 96, 0.30)'],
    [1.18, 'rgba(252, 210, 132, 0.42)'],
  ] as const;
  for (const [scale, color] of glow) {
    ctx.beginPath();
    ctx.arc(0, hover, r * scale * haloBoost, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  ctx.beginPath();
  ctx.arc(0, hover, r, 0, Math.PI * 2);
  ctx.fillStyle = '#e8883e';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, hover, r * 0.96, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(252, 196, 116, 0.85)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(-r * 0.16, hover - r * 0.18, r * 0.66, 0, Math.PI * 2);
  ctx.fillStyle = '#f8c070';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-r * 0.22, hover - r * 0.24, r * 0.38, 0, Math.PI * 2);
  ctx.fillStyle = '#fdf0c4';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-r * 0.26, hover - r * 0.28, r * 0.18, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  const spin = ca.active ? ca.t * 1.15 : 0;
  for (const [a0, len, w, al] of [
    [-1.05, 0.75, 1.4, 0.5], [-2.1, 0.62, 1.2, 0.4],
    [0.45, 0.58, 1.1, 0.34], [2.6, 0.5, 1.0, 0.3],
  ] as const) {
    const a = a0 + spin;
    const ext = len * (ca.active ? 1 + 0.18 * ca.flicker + 0.35 * ca.strike : 1);
    seg(ctx, Math.cos(a) * r * 1.05, hover + Math.sin(a) * r * 1.05,
      Math.cos(a) * r * (1 + ext), hover + Math.sin(a) * r * (1 + ext),
      `rgba(252, 208, 140, ${al})`, w);
  }

  ([
    [-r * 2.6, -r * 1.7, 0.9, 0.75],
    [r * 2.4, -r * 2.1, 0.8, 0.68],
    [r * 2.7, r * 0.9, 0.65, 0.55],
    [-r * 2.2, r * 1.9, 0.6, 0.5],
    [r * 1.2, -r * 2.8, 0.5, 0.45],
  ] as const).forEach(([ax, ay, ar, aa], i) => {
    const ang = ca.active ? ca.t * (1.2 + i * 0.18) : 0;
    const cs = Math.cos(ang), sn = Math.sin(ang);
    const rx = ca.active ? ax * cs - ay * sn : ax;
    const ry = ca.active ? ax * sn + ay * cs : ay;
    ctx.beginPath();
    ctx.arc(rx, hover + ry, ar, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(250, 200, 130, ${aa})`;
    ctx.fill();
  });

  ctx.beginPath();
  ctx.ellipse(0, hover + r * 0.72, r * 0.62, r * 0.24, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(248, 190, 120, 0.45)';
  ctx.fill();

  if (ca.flash > 0.1) drawCultFlash(ctx, r * 0.75, hover, ca, 5.2, 'rgba(255, 142, 54, 0.85)', '#fff8d6');
  void m;
  ctx.restore();
}
