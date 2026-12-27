/**
 * 收容扩展 · 收割者（`reaper`）美术 —— 献祭池孕育的高危空中飞行收容体。
 *
 * 视觉特征：
 * - 空中悬停（`layer: 'air', flight: true`）：脚下无实体步伐，地面投下缓慢扩散的暗血红血雾影；
 * - 身披残破飘逸的炭黑与暗绯红双层兜帽斗篷，下摆裂作随风翻卷的血雾碎缕；
 * - 深邃兜帽内隐现惨白祭祀骨面与两点锐利猩红瞳光；
 * - 双手斜握一柄修长弯曲的黑铁巨镰，镰刃边缘泛起血红寒光，随 `opts.time` 悬停起伏。
 *
 * 坐标系约定：原点 = 脚底中心，1 倍大小，y 向上为负，朝右画（`opts.facing` ±1 镜像），西北受光。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { poly, strokeSeg } from '../angled-units-era1.ts';

const REAPER_PAL = {
  shadowBlood: 'rgba(95, 14, 18, 0.52)',
  shadowRim: 'rgba(185, 28, 28, 0.42)',
  cloakLit: '#5b1920',     // 暗绯红受光斗篷
  cloakMid: '#2b1216',     // 暗血黑中调
  cloakShade: '#14090c',   // 炭黑深影
  trimRed: '#b91c1c',      // 祭祀暗红滚边
  bone: '#e7dfd0',         // 惨白祭祀骨面
  boneShade: '#a69d8c',
  eyeGlow: '#ff2e2e',      // 猩红瞳光
  haft: '#2e2724',         // 黑铁镰柄
  bladeLit: '#d4dce6',     // 镰刃寒光
  bladeMid: '#64707d',
  bladeBlood: '#dc2626',   // 镰锋血芒
  edge: 'rgba(10, 6, 8, 0.88)',
} as const;

export function paintReaper(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = REAPER_PAL;
  const t = opts.time ?? 0;
  const hover = Math.sin(t * 2.4) * 1.45;
  const sway = Math.cos(t * 1.9) * 0.7;

  ctx.save();
  ctx.scale(opts.facing, 1);

  // 1. 地面血雾投影（收割者走过之处化为献祭池）
  ctx.fillStyle = C.shadowBlood;
  ctx.beginPath();
  ctx.ellipse(0.4, 0.6, 6.8 - hover * 0.25, 2.4 - hover * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = C.shadowRim;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.ellipse(0.4, 0.6, 5.2, 1.7, 0, 0, Math.PI * 2);
  ctx.stroke();

  // 升腾/滴落的细碎血雾粒子
  for (let i = 0; i < 3; i += 1) {
    const p = ((t * 0.9 + i * 0.33) % 1);
    const px = -2.8 + i * 2.8 + Math.sin(t * 2 + i) * 0.8;
    const py = -1.2 - p * 8.5;
    ctx.fillStyle = `rgba(185, 28, 28, ${(0.55 * (1 - p)).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(px, py, 0.75 * (1 - p * 0.4), 0, Math.PI * 2);
    ctx.fill();
  }

  // 整体空中悬停偏移
  ctx.save();
  ctx.translate(0, -3.4 + hover);

  // 2. 背后残破展开的血红暗影斗篷后摆
  poly(
    ctx,
    [
      [-1.8, -19.2],
      [-6.8 - sway, -13.5],
      [-8.4 - sway * 1.3, -4.6],
      [-5.0 - sway, -6.2],
      [-3.4, -1.6],
      [-0.8, -4.4],
      [1.4, -1.0],
      [3.8, -5.0],
      [5.4 + sway * 0.6, -2.4],
      [4.2, -13.8],
    ],
    C.cloakShade,
    C.edge,
    0.55,
  );

  // 3. 收割者主体长袍与猩红肩披（身躯略微前倾，呈现悬空掠袭姿态）
  poly(
    ctx,
    [
      [-3.8, -18.4],
      [3.2, -18.4],
      [4.2, -5.2],
      [1.8, -2.2],
      [-0.4, -5.0],
      [-2.8, -1.8],
      [-4.6, -5.8],
    ],
    C.cloakMid,
    C.edge,
    0.55,
  );
  // 受光暗绯红前襟、宽披肩与祭祀滚边
  poly(ctx, [[-4.4, -17.6], [0.4, -18.4], [0.0, -13.6], [-4.8, -13.2]], C.cloakLit, C.edge, 0.45);
  poly(ctx, [[-3.6, -13.6], [0.0, -13.6], [-0.4, -5.0], [-4.2, -6.0]], C.cloakLit);
  strokeSeg(ctx, -3.8, -18.2, -4.4, -6.0, C.trimRed, 0.72);
  strokeSeg(ctx, 2.8, -18.0, 3.8, -5.4, C.trimRed, 0.65);

  // 4. 修长弯曲黑铁巨镰（置在胸前斜握，双手紧抓镰柄，彻底消除“胸前纽扣”错觉）
  strokeSeg(ctx, -5.4, -2.6, 5.4, -23.6, C.haft, 1.3);
  strokeSeg(ctx, -5.4, -2.6, 5.4, -23.6, '#5c504a', 0.42);

  // 巨镰弯曲刃面（宽弧寒铁 + 血红刃锋 + 刃根血棘）
  ctx.save();
  ctx.fillStyle = C.bladeMid;
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.moveTo(4.9, -23.2);
  ctx.bezierCurveTo(11.4, -24.8, 14.0, -18.6, 10.8, -11.8);
  ctx.bezierCurveTo(10.3, -16.6, 8.2, -20.2, 3.8, -20.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = C.bladeLit;
  ctx.lineWidth = 0.78;
  ctx.beginPath();
  ctx.moveTo(5.1, -22.8);
  ctx.bezierCurveTo(10.2, -23.9, 12.6, -19.0, 10.7, -12.8);
  ctx.stroke();

  ctx.strokeStyle = C.bladeBlood;
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(4.2, -20.5);
  ctx.bezierCurveTo(8.2, -19.9, 10.3, -16.4, 10.7, -12.0);
  ctx.stroke();
  ctx.restore();

  // 宽垂袖与暗铁枯爪紧握在镰柄两点上（(-1.6,-10.0) 与 (1.0,-15.0)）
  poly(ctx, [[-3.6, -15.8], [-1.6, -14.8], [-1.0, -9.8], [-3.2, -10.4]], C.cloakLit, C.edge, 0.45);
  poly(ctx, [[2.6, -16.6], [3.6, -15.2], [1.6, -14.2], [0.4, -15.6]], C.cloakShade, C.edge, 0.45);
  ctx.fillStyle = C.boneShade;
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.ellipse(-1.6, -10.0, 1.05, 0.78, -0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(1.0, -15.0, 1.05, 0.78, -0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 5. 深邃兜帽与惨白祭祀骨面
  poly(
    ctx,
    [
      [-3.6, -18.6],
      [-4.2, -22.2],
      [-0.6, -25.4],
      [3.2, -23.2],
      [3.6, -18.6],
    ],
    C.cloakMid,
    C.edge,
    0.55,
  );
  poly(ctx, [[-4.2, -22.2], [-0.6, -25.4], [0.6, -24.4], [-2.8, -19.0]], C.cloakLit);

  // 兜帽深黑内腔
  ctx.fillStyle = '#090507';
  ctx.beginPath();
  ctx.ellipse(0.4, -20.8, 2.3, 2.7, 0.08, 0, Math.PI * 2);
  ctx.fill();

  // 惨白半面骨甲
  poly(ctx, [[-1.0, -22.4], [1.8, -22.2], [1.5, -19.2], [0.3, -18.5], [-0.9, -19.6]], C.bone, C.edge, 0.45);
  poly(ctx, [[0.5, -22.2], [1.8, -22.2], [1.5, -19.2], [0.4, -18.6]], C.boneShade);

  // 两点锐利猩红瞳光
  ctx.fillStyle = C.eyeGlow;
  ctx.beginPath();
  ctx.arc(-0.2, -21.0, 0.62, 0, Math.PI * 2);
  ctx.arc(1.2, -20.9, 0.62, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  ctx.restore();
}
