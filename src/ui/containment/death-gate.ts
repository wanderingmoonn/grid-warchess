/**
 * 收容扩展 · 死境之门系列美术（2027-01-02）：
 *   1. `death-gate-door`（死境之门）：地球上的异空间黑石传送门，暗紫猩红漩涡吞噬寒雾；
 *   2. `death-gate-spawn`（生门）：死境内的苍白石柱归途之门，门内流淌青白/淡金微光涟漪；
 *   3. `black-figure`（黑色人影）：极瘦削的纯黑剪影猎手，墨烟升腾、裂隙双瞳与猩红夺心利爪。
 *
 * 坐标系约定：原点 = 脚底中心，1 倍大小，y 向上为负，朝右画（`opts.facing` ±1 镜像），西北受光。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { poly, strokeSeg } from '../angled-units-era1.ts';

const DOOR_PAL = {
  shadowVoid: 'rgba(12, 8, 18, 0.56)',
  shadowRim: 'rgba(153, 27, 27, 0.42)',
  stoneLit: '#4b4654',
  stoneMid: '#2a2631',
  stoneDark: '#17141d',
  voidDeep: '#07050b',
  voidMid: '#1f102c',
  voidSwirl: '#6d28d9',
  crimsonGlow: '#dc2626',
  runeGlow: '#ef4444',
  chain: '#524b5e',
  edge: 'rgba(8, 6, 12, 0.9)',
} as const;

const SPAWN_PAL = {
  shadowAura: 'rgba(125, 211, 252, 0.34)',
  shadowCore: 'rgba(15, 23, 42, 0.34)',
  marbleLit: '#f1f5f9',
  marbleMid: '#cbd5e1',
  marbleDark: '#64748b',
  trimGold: '#d4af37',
  portalOuter: '#38bdf8',
  portalMid: '#bae6fd',
  portalCore: '#f8fafc',
  edge: 'rgba(30, 41, 59, 0.82)',
} as const;

const FIGURE_PAL = {
  shadowInk: 'rgba(8, 6, 12, 0.58)',
  bodyCore: '#0b090f',
  bodyMid: '#18141f',
  bodyRim: '#3a2d45',
  smoke: 'rgba(20, 14, 28, 0.65)',
  eyeWhite: '#f8fafc',
  eyeRed: '#ef4444',
  clawBlood: '#b91c1c',
  clawTip: '#f87171',
  edge: 'rgba(0, 0, 0, 0.92)',
} as const;

/** 1. 死境之门（`death-gate-door`）：立于焦黑裂石基座的暗紫深渊之门 */
export function paintDeathGateDoor(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = DOOR_PAL;
  const t = opts.time ?? 0;
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.6);

  ctx.save();
  ctx.scale(opts.facing, 1);

  // 地面暗影裂隙与猩红微环
  ctx.fillStyle = C.shadowVoid;
  ctx.beginPath();
  ctx.ellipse(0, 0.8, 10.6, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(185, 28, 28, ${(0.28 + pulse * 0.34).toFixed(2)})`;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.ellipse(0, 0.8, 8.8 + pulse * 0.7, 2.9 + pulse * 0.25, 0, 0, Math.PI * 2);
  ctx.stroke();

  // 阶梯状黑曜石基座
  poly(ctx, [[-9.2, 0.2], [9.2, 0.2], [7.8, -2.4], [-7.8, -2.4]], C.stoneDark, C.edge, 0.6);
  poly(ctx, [[-8.0, -2.4], [8.0, -2.4], [6.8, -4.0], [-6.8, -4.0]], C.stoneMid, C.edge, 0.55);
  poly(ctx, [[-7.6, -2.4], [0.6, -2.4], [0.2, -3.9], [-6.7, -3.9]], C.stoneLit);

  // 门内漆黑深渊（先画内腔再盖石框）
  poly(ctx, [[-5.0, -3.8], [5.0, -3.8], [4.6, -22.2], [0, -25.4], [-4.6, -22.2]], C.voidDeep);

  // 旋转深渊漩涡（随时间呼吸与旋转）
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-4.8, -3.8);
  ctx.lineTo(4.8, -3.8);
  ctx.lineTo(4.5, -22.0);
  ctx.lineTo(0, -25.0);
  ctx.lineTo(-4.5, -22.0);
  ctx.closePath();
  ctx.clip();

  const cx = 0;
  const cy = -14.2;
  const grad = ctx.createRadialGradient(cx, cy, 0.8, cx, cy, 9.8);
  grad.addColorStop(0, `rgba(220, 38, 38, ${(0.55 + pulse * 0.3).toFixed(2)})`);
  grad.addColorStop(0.38, 'rgba(109, 40, 217, 0.62)');
  grad.addColorStop(0.75, 'rgba(24, 10, 38, 0.92)');
  grad.addColorStop(1, C.voidDeep);
  ctx.fillStyle = grad;
  ctx.fillRect(-6, -26, 12, 23);

  // 三道暗紫涡旋弧
  for (let i = 0; i < 3; i += 1) {
    const a0 = t * 1.55 + (i * Math.PI * 2) / 3;
    ctx.strokeStyle = i === 0 ? 'rgba(248, 113, 113, 0.72)' : 'rgba(167, 139, 250, 0.56)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.arc(cx, cy, 2.2 + i * 1.7 + pulse * 0.35, a0, a0 + 2.1);
    ctx.stroke();
  }
  ctx.restore();

  // 左/右石柱（哥特风断裂尖碑）
  poly(ctx, [[-7.2, -3.8], [-4.6, -3.8], [-4.4, -22.8], [-6.8, -23.4]], C.stoneLit, C.edge, 0.6);
  poly(ctx, [[-5.6, -3.8], [-4.6, -3.8], [-4.4, -22.8], [-5.4, -23.0]], C.stoneDark);
  poly(ctx, [[4.6, -3.8], [7.2, -3.8], [6.8, -23.4], [4.4, -22.8]], C.stoneMid, C.edge, 0.6);
  poly(ctx, [[5.8, -3.8], [7.2, -3.8], [6.8, -23.4], [5.6, -23.1]], C.stoneDark);

  // 门楣尖顶与残破石冠
  poly(ctx, [[-7.6, -22.4], [0, -28.6], [7.6, -22.4], [4.8, -21.8], [0, -25.4], [-4.8, -21.8]], C.stoneMid, C.edge, 0.62);
  poly(ctx, [[-7.4, -22.4], [0, -28.4], [0.2, -25.5], [-4.8, -21.8]], C.stoneLit);

  // 半掩的厚重黑铁门扇（左侧外倾，暗示门后死境正在外泄）
  poly(ctx, [[-4.8, -3.8], [-2.5, -4.6], [-2.4, -21.0], [-4.6, -21.8]], C.stoneDark, C.edge, 0.5);
  strokeSeg(ctx, -4.4, -9.5, -2.7, -10.0, C.chain, 0.6);
  strokeSeg(ctx, -4.4, -16.8, -2.6, -17.1, C.chain, 0.6);

  // 门柱上的微弱猩红禁锢符纹
  const runeAlpha = (0.42 + pulse * 0.52).toFixed(2);
  strokeSeg(ctx, -5.8, -8.0, -5.8, -11.5, `rgba(239, 68, 68, ${runeAlpha})`, 0.72);
  strokeSeg(ctx, -5.8, -15.5, -5.8, -19.0, `rgba(239, 68, 68, ${runeAlpha})`, 0.72);
  strokeSeg(ctx, 5.8, -8.0, 5.8, -11.5, `rgba(239, 68, 68, ${runeAlpha})`, 0.72);
  strokeSeg(ctx, 5.8, -15.5, 5.8, -19.0, `rgba(239, 68, 68, ${runeAlpha})`, 0.72);

  // 门楣中心猩红眼印
  ctx.fillStyle = C.runeGlow;
  ctx.beginPath();
  ctx.arc(0, -26.5, 0.85 + pulse * 0.25, 0, Math.PI * 2);
  ctx.fill();

  // 门缝飘出的丝丝阴雾粒子
  for (let i = 0; i < 3; i += 1) {
    const p = (t * 0.65 + i * 0.33) % 1;
    const px = -1.8 + i * 1.9 + Math.sin(t * 2.2 + i * 2) * 1.1;
    const py = -5.5 - p * 16.5;
    ctx.fillStyle = `rgba(109, 40, 217, ${(0.48 * (1 - p)).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(px, py, 0.9 * (1 - p * 0.4), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/** 2. 生门（`death-gate-spawn`）：死境内的苍白石柱归途之门，青白光幕清晰指引生路 */
export function paintDeathGateSpawn(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = SPAWN_PAL;
  const t = opts.time ?? 0;
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);

  ctx.save();
  ctx.scale(opts.facing, 1);

  // 地面柔亮青白光晕（在漆黑的死境棋盘上极其醒目）
  ctx.fillStyle = C.shadowCore;
  ctx.beginPath();
  ctx.ellipse(0, 0.8, 10.2, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(125, 211, 252, ${(0.24 + pulse * 0.2).toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(0, 0.6, 8.6 + pulse * 0.8, 2.8 + pulse * 0.25, 0, 0, Math.PI * 2);
  ctx.fill();

  // 苍白石阶基座
  poly(ctx, [[-8.6, 0.2], [8.6, 0.2], [7.2, -2.4], [-7.2, -2.4]], C.marbleDark, C.edge, 0.55);
  poly(ctx, [[-7.4, -2.4], [7.4, -2.4], [6.4, -3.8], [-6.4, -3.8]], C.marbleMid, C.edge, 0.5);
  poly(ctx, [[-7.2, -2.4], [0.8, -2.4], [0.4, -3.7], [-6.3, -3.7]], C.marbleLit);

  // 拱门内通往现世的青白/淡金水幕光门
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-4.6, -3.7);
  ctx.lineTo(4.6, -3.7);
  ctx.lineTo(4.6, -18.5);
  ctx.arc(0, -18.5, 4.6, 0, Math.PI, true);
  ctx.closePath();
  ctx.clip();

  const grad = ctx.createLinearGradient(0, -23.5, 0, -3.7);
  grad.addColorStop(0, C.portalCore);
  grad.addColorStop(0.45, C.portalMid);
  grad.addColorStop(1, C.portalOuter);
  ctx.fillStyle = grad;
  ctx.fillRect(-5, -24, 10, 21);

  // 上升的水幕涟漪横纹
  for (let i = 0; i < 3; i += 1) {
    const p = (t * 0.55 + i * 0.33) % 1;
    const ry = -4.2 - p * 18.2;
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.72 * (1 - Math.abs(p - 0.5) * 1.6)).toFixed(2)})`;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(-4.4, ry);
    ctx.quadraticCurveTo(0, ry - 1.2 * Math.sin(t * 3 + i), 4.4, ry);
    ctx.stroke();
  }
  ctx.restore();

  // 苍白大理石圆拱双柱
  poly(ctx, [[-6.8, -3.7], [-4.5, -3.7], [-4.5, -19.2], [-6.6, -19.2]], C.marbleLit, C.edge, 0.55);
  poly(ctx, [[-5.3, -3.7], [-4.5, -3.7], [-4.5, -19.2], [-5.3, -19.2]], C.marbleMid);
  poly(ctx, [[4.5, -3.7], [6.8, -3.7], [6.6, -19.2], [4.5, -19.2]], C.marbleMid, C.edge, 0.55);
  poly(ctx, [[5.7, -3.7], [6.8, -3.7], [6.6, -19.2], [5.7, -19.2]], C.marbleDark);

  // 圆拱石环（外圈受光 + 金色拱心石）
  ctx.strokeStyle = C.marbleLit;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, -18.5, 5.65, Math.PI, 0, false);
  ctx.stroke();
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.arc(0, -18.5, 6.9, Math.PI, 0, false);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -18.5, 4.45, Math.PI, 0, false);
  ctx.stroke();

  // 顶部淡金拱心印记与光尘
  poly(ctx, [[-1.3, -23.0], [0, -26.4], [1.3, -23.0], [0, -22.2]], C.trimGold, C.edge, 0.45);
  for (let i = 0; i < 3; i += 1) {
    const p = (t * 0.72 + i * 0.33) % 1;
    const px = -2.2 + i * 2.2 + Math.cos(t * 2 + i) * 0.7;
    const py = -5.0 - p * 18.0;
    ctx.fillStyle = `rgba(254, 240, 138, ${(0.85 * (1 - p)).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(px, py, 0.65, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/** 3. 黑色人影（`black-figure`）：死境隐形夺心猎手，修长漆黑剪影、墨烟与猩红利爪 */
export function paintBlackFigure(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = FIGURE_PAL;
  const t = opts.time ?? 0;
  const sway = Math.sin(t * 2.8) * 0.75;
  const hunch = Math.cos(t * 2.1) * 0.45;

  ctx.save();
  ctx.scale(opts.facing, 1);

  // 脚下融于地面的墨影残渍
  ctx.fillStyle = C.shadowInk;
  ctx.beginPath();
  ctx.ellipse(0.3, 0.7, 6.2, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // 脚底向上蒸腾的墨色雾缕
  for (let i = 0; i < 4; i += 1) {
    const p = (t * 0.85 + i * 0.25) % 1;
    const px = -3.4 + i * 2.3 + Math.sin(t * 2.6 + i * 1.7) * 0.9;
    const py = -1.5 - p * 17.0;
    ctx.fillStyle = `rgba(18, 12, 26, ${(0.55 * (1 - p)).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(px, py, 1.15 * (1 - p * 0.45), 0, Math.PI * 2);
    ctx.fill();
  }

  // 修长略曲的双腿（底部融入黑雾）
  poly(ctx, [[-2.4, 0.4], [-1.0, 0.4], [-1.6, -10.8], [-3.0, -10.6]], C.bodyCore, C.edge, 0.45);
  poly(ctx, [[0.8, 0.4], [2.4, 0.4], [1.9, -10.4], [0.5, -10.8]], C.bodyCore, C.edge, 0.45);

  // 极瘦削前倾的躯干与锯齿墨影边缘
  poly(
    ctx,
    [
      [-3.1, -10.2],
      [2.1, -10.2],
      [3.2 + hunch * 0.4, -19.2],
      [0.6, -20.6],
      [-2.8 - sway * 0.3, -19.0],
      [-3.8 - sway * 0.4, -14.2],
    ],
    C.bodyCore,
    C.bodyRim,
    0.45,
  );
  // 淡淡的暗紫轮廓高光（确保在深色死境背景上仍能看清剪影！）
  strokeSeg(ctx, -2.8 - sway * 0.3, -18.8, -3.5 - sway * 0.4, -14.0, C.bodyRim, 0.65);

  // 后臂（长臂垂挂，尖爪渗红）
  poly(ctx, [[-2.8, -18.4], [-4.4 - sway, -12.6], [-5.2 - sway, -7.2], [-3.8 - sway, -7.5], [-2.2, -14.6]], C.bodyMid, C.edge, 0.4);
  // 后爪猩红尖刺
  strokeSeg(ctx, -5.0 - sway, -7.2, -5.9 - sway, -5.0, C.clawBlood, 0.72);
  strokeSeg(ctx, -4.3 - sway, -7.2, -4.6 - sway, -4.8, C.clawTip, 0.62);

  // 前臂（向前探出作夺心抓握姿态）
  poly(ctx, [[1.8, -18.2], [5.2 + hunch, -15.0], [7.2 + hunch, -11.4], [5.8 + hunch, -10.4], [3.6 + hunch, -13.6], [0.8, -16.2]], C.bodyCore, C.bodyRim, 0.45);
  // 前爪三根猩红利爪（呼应「夺取心脏」能力）
  const cx = 6.6 + hunch;
  const cy = -11.0;
  strokeSeg(ctx, cx, cy, cx + 2.4, cy - 1.1, C.clawBlood, 0.8);
  strokeSeg(ctx, cx + 0.1, cy + 0.4, cx + 2.7, cy + 0.5, C.clawTip, 0.75);
  strokeSeg(ctx, cx - 0.3, cy + 0.8, cx + 2.0, cy + 2.0, C.clawBlood, 0.75);

  // 微微歪斜的无面漆黑头部 + 两道惨白/猩红裂隙凝视
  ctx.save();
  ctx.translate(0.6 + hunch * 0.4, -22.6);
  ctx.rotate(0.08 + sway * 0.05);
  ctx.fillStyle = C.bodyCore;
  ctx.strokeStyle = C.bodyRim;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, 2.5, 3.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 头顶溢散的一缕黑烟
  poly(ctx, [[-1.6, -2.6], [-0.4, -5.2 - sway * 0.5], [1.2, -4.0], [1.8, -2.3]], C.smoke);

  // 裂隙双眼（细窄惨白内芯 + 猩红微晕）
  strokeSeg(ctx, -0.4, -0.3, 0.6, -0.5, C.eyeRed, 0.95);
  strokeSeg(ctx, 1.1, -0.4, 2.0, -0.2, C.eyeRed, 0.95);
  strokeSeg(ctx, -0.2, -0.3, 0.5, -0.45, C.eyeWhite, 0.45);
  strokeSeg(ctx, 1.2, -0.35, 1.85, -0.25, C.eyeWhite, 0.45);
  ctx.restore();

  ctx.restore();
}
