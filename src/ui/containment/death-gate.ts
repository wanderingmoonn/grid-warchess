/**
 * 收容扩展 · 死境之门 / 生门 / 黑色人影 美术（2026-12-29 补画）。
 *
 * 三者属同一收容物「死境之门」（异空间类），此前只落了规则与占位，斜俯视棋盘上
 * 没有专属美术（p1-parity 的全扩展覆盖率测试因此一直红）。这里按设定补上：
 * - 死境之门（地球上的建筑）：一扇钉在灰黑石框里的漆黑门洞，门内是翻滚的红黑死境漩涡；
 *   门楣挂着一枚惨白心脏印记，门框两侧有铁链垂下；随 `opts.time` 门内漩涡微转。
 * - 生门（死境里的建筑）：一扇苍白骨白的拱门，门洞里透出温暖天光，门楣同样带心脏印记，
 *   与死门成对（死门把人送进去、生门把人送回来）。
 * - 黑色人影（衍生物单位）：一团高瘦的人形墨黑剪影，边缘带轻微消散的墨雾，只有两点
 *   猩红眼芒；常态隐形时几乎融进地面（透明度压低），出手后现形变实。
 *
 * 坐标系约定：原点 = 脚底中心，1 倍大小，y 向上为负，西北受光。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { poly, strokeSeg } from '../angled-units-era1.ts';

/** 死境之门 / 生门 / 黑色人影 共用一套红黑死境色板 */
const DEATH_PAL = {
  ironLit: '#6b6470',
  ironMid: '#454049',
  ironShade: '#242028',
  stoneEdge: 'rgba(10, 6, 8, 0.9)',
  doorVoid: '#07030a',
  swirlRed: '#b91c1c',
  swirlBlood: '#7f1d1d',
  swirlGlow: 'rgba(220, 38, 38, 0.55)',
  bone: '#e7dfd0',
  boneShade: '#a69d8c',
  boneEdge: 'rgba(30, 20, 12, 0.75)',
  warmLight: '#fff7e0',
  warmMid: '#f2d7a1',
  warmShade: '#b58a4e',
  figure: '#0b0709',
  figureMid: '#1c1216',
  figureEdge: 'rgba(0, 0, 0, 0.95)',
  eye: '#ff2e2e',
  chain: 'rgba(120, 116, 128, 0.8)',
} as const;

/** 门内翻滚的红黑漩涡（死门门洞） */
function paintSwirl(ctx: CanvasRenderingContext2D, t: number, w: number, h: number): void {
  const grad = ctx.createRadialGradient(-w * 0.15, -h * 0.55, 0.6, 0, -h * 0.5, Math.max(w, h) * 0.72);
  grad.addColorStop(0, '#3b0b12');
  grad.addColorStop(0.45, '#160508');
  grad.addColorStop(1, DEATH_PAL.doorVoid);
  ctx.fillStyle = grad;
  ctx.fillRect(-w, -h, w * 2, h * 2);
  // 旋转的几条血雾弧线（只画在门洞范围内）
  ctx.save();
  ctx.beginPath();
  ctx.rect(-w + 0.8, -h + 0.8, w * 2 - 1.6, h - 1.6);
  ctx.clip();
  const rot = t * 0.9;
  for (let i = 0; i < 3; i += 1) {
    const ang = rot + i * 2.1;
    ctx.strokeStyle = i === 0 ? DEATH_PAL.swirlGlow : `rgba(153, 27, 27, ${0.5 - i * 0.12})`;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.52, w * (0.7 - i * 0.18), h * (0.34 - i * 0.07), ang * 0.18, ang, ang + Math.PI * 1.1);
    ctx.stroke();
  }
  ctx.restore();
}

/** 门楣上的心脏印记（惨白发光的小心脏，死门/生门共用） */
function paintHeartMark(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, glow = true): void {
  if (glow) {
    ctx.fillStyle = 'rgba(220, 38, 38, 0.35)';
    ctx.beginPath();
    ctx.arc(x, y, r * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = DEATH_PAL.bone;
  ctx.beginPath();
  ctx.moveTo(x, y + r * 0.9);
  ctx.bezierCurveTo(x - r * 1.5, y - r * 0.1, x - r * 0.9, y - r * 1.25, x, y - r * 0.42);
  ctx.bezierCurveTo(x + r * 0.9, y - r * 1.25, x + r * 1.5, y - r * 0.1, x, y + r * 0.9);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = DEATH_PAL.boneEdge;
  ctx.lineWidth = 0.34;
  ctx.stroke();
}

/** 死境之门（`death-gate-door`）：地球上通往死境的建筑 */
export function paintDeathGateDoor(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = DEATH_PAL;
  const t = opts.time ?? 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 地面阴影
  ctx.fillStyle = 'rgba(12, 6, 10, 0.36)';
  ctx.beginPath();
  ctx.ellipse(0.4, 0.5, 10.2, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // 石门框：外框（西北受光）
  poly(ctx, [[-9.4, 0.2], [-9.0, -22.5], [-6.6, -26.2], [6.6, -26.2], [9.0, -22.5], [9.4, 0.2]], C.ironLit, C.stoneEdge, 0.7);
  poly(ctx, [[-9.0, -22.5], [9.0, -22.5], [8.2, -24.6], [-8.2, -24.6]], C.ironMid);
  // 门洞：漆黑底 + 漩涡
  poly(ctx, [[-6.8, -1.2], [-6.6, -21.4], [-4.8, -24.0], [4.8, -24.0], [6.6, -21.4], [6.8, -1.2]], C.doorVoid);
  // 门洞内 (0, -11.5) 附近画漩涡（把局部坐标平移到门洞中心）
  ctx.save();
  ctx.translate(0, -12.6);
  ctx.beginPath();
  ctx.rect(-6.8, -11.6, 13.6, 22.8);
  ctx.clip();
  ctx.translate(0, 11.6);
  paintSwirl(ctx, t, 6.8, 24.0);
  ctx.restore();

  // 门框内缘高光（西北侧）
  strokeSeg(ctx, -6.4, -21.6, -6.6, -1.6, 'rgba(255, 236, 220, 0.16)', 0.5);
  strokeSeg(ctx, -6.4, -21.6, -4.8, -23.8, 'rgba(255, 236, 220, 0.2)', 0.5);

  // 两侧垂链
  for (const sx of [-8.6, 8.6]) {
    for (let k = 0; k < 5; k += 1) {
      const y0 = -19.6 + k * 3.6;
      ctx.strokeStyle = C.chain;
      ctx.lineWidth = 0.62;
      ctx.beginPath();
      ctx.ellipse(sx, y0, 0.9, 1.5, 0.25 * (k % 2 ? 1 : -1), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 门楣心脏印记（死境的地标）
  paintHeartMark(ctx, 0, -25.4, 1.9);

  // 门底阴影压边
  strokeSeg(ctx, -9.4, 0.2, 9.4, 0.2, 'rgba(0, 0, 0, 0.45)', 0.9);
  ctx.restore();
}

/** 生门（`death-gate-spawn`）：死境里通往地球的骨白拱门 */
export function paintDeathGateSpawn(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = DEATH_PAL;
  const t = opts.time ?? 0;
  const glow = 0.5 + Math.sin(t * 1.6) * 0.12;
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 地面阴影与门内暖光落在地面的光斑
  ctx.fillStyle = 'rgba(12, 6, 10, 0.36)';
  ctx.beginPath();
  ctx.ellipse(0.4, 0.5, 9.8, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(255, 247, 224, ${(0.14 * glow / 0.5).toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(0, 0.2, 6.4, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // 骨白拱门：两条门柱 + 半圆拱顶
  ctx.fillStyle = C.bone;
  ctx.strokeStyle = C.boneEdge;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-8.8, 0.2);
  ctx.lineTo(-8.2, -17.4);
  ctx.quadraticCurveTo(-8.0, -25.0, 0, -25.4);
  ctx.quadraticCurveTo(8.0, -25.0, 8.2, -17.4);
  ctx.lineTo(8.8, 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 门柱背光侧（东南）
  poly(ctx, [[4.6, 0.2], [4.6, -16.6], [8.2, -17.4], [8.8, 0.2]], C.boneShade);
  // 门楣横梁（略深一层的骨色）
  poly(ctx, [[-8.4, -16.8], [8.4, -16.8], [8.2, -19.2], [-8.2, -19.2]], C.boneShade);
  // 门洞：暖白天光
  const grad = ctx.createLinearGradient(0, -24, 0, -1);
  grad.addColorStop(0, C.warmLight);
  grad.addColorStop(0.5, C.warmMid);
  grad.addColorStop(1, C.warmShade);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-4.9, -1.0);
  ctx.lineTo(-4.8, -16.2);
  ctx.quadraticCurveTo(-4.4, -20.8, 0, -21.0);
  ctx.quadraticCurveTo(4.4, -20.8, 4.8, -16.2);
  ctx.lineTo(4.9, -1.0);
  ctx.closePath();
  ctx.fill();
  // 门洞里的一道柔光柱（呼吸亮度）
  ctx.fillStyle = `rgba(255, 255, 240, ${(0.3 * glow).toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(0, -10.5, 2.6, 8.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // 门楣心脏印记
  paintHeartMark(ctx, 0, -23.4, 1.7, false);
  // 门底压边
  strokeSeg(ctx, -8.8, 0.2, 8.8, 0.2, 'rgba(20, 12, 8, 0.4)', 0.8);
  ctx.restore();
}

/** 黑色人影（`black-figure`）：高瘦墨黑剪影，两点猩红眼芒 */
export function paintBlackFigure(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = DEATH_PAL;
  const t = opts.time ?? 0;
  // 常态隐形（还没出手）→ 半透明黑影；出手后现形变实。
  // 渲染层对「隐形」已经会压暗单位，这里再加一层让它在格子上接近虚无。
  const acted = !!(opts.unit as { acted?: boolean } | undefined)?.acted;
  const alpha = acted ? 1 : 0.42;
  const sway = Math.sin(t * 1.3) * 0.5;
  const drift = Math.cos(t * 0.9 + 0.6) * 0.35;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.scale(opts.facing, 1);

  // 脚下淡影
  ctx.fillStyle = 'rgba(8, 4, 6, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0.3, 0.4, 6.6, 2.0, 0, 0, Math.PI * 2);
  ctx.fill();

  // 剪影主体：细长双腿 → 瘦高躯干 → 低垂的头（整体略前倾，像在潜行）
  ctx.save();
  ctx.translate(drift, 0);
  ctx.fillStyle = C.figure;
  ctx.strokeStyle = C.figureEdge;
  ctx.lineWidth = 0.5;
  // 双腿（分开站立）
  poly(ctx, [[-3.2, 0.4], [-2.2, -10.8], [-0.8, -10.8], [-1.0, 0.4]], C.figure, C.figureEdge, 0.4);
  poly(ctx, [[1.0, 0.4], [0.8, -10.8], [2.2, -10.8], [3.2, 0.4]], C.figure, C.figureEdge, 0.4);
  // 躯干（窄肩、微弓背）
  ctx.beginPath();
  ctx.moveTo(-2.6, -10.4);
  ctx.quadraticCurveTo(-4.2, -14.0, -3.4, -18.2);
  ctx.quadraticCurveTo(-2.8, -20.4, -0.6 + sway * 0.3, -20.9);
  ctx.quadraticCurveTo(1.0, -21.2, 2.6, -19.6);
  ctx.quadraticCurveTo(4.0, -16.6, 3.0, -12.0);
  ctx.lineTo(2.4, -10.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 垂下的手臂（两侧，略外摆）
  poly(ctx, [[-3.4, -18.0], [-4.8 + sway * 0.4, -15.4], [-4.5 + sway * 0.5, -11.2], [-3.2, -12.2], [-2.6, -16.8]], C.figureMid, C.figureEdge, 0.4);
  poly(ctx, [[3.2, -18.2], [4.4 + sway * 0.4, -15.0], [4.2 + sway * 0.5, -10.6], [3.0, -11.6], [2.6, -16.6]], C.figureMid, C.figureEdge, 0.4);
  // 头（小、略低）
  ctx.fillStyle = C.figure;
  ctx.beginPath();
  ctx.ellipse(0.1 + sway * 0.5, -22.6, 2.5, 2.9, 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 头颈之间的黑色墨雾（消散感）
  ctx.fillStyle = 'rgba(11, 7, 9, 0.35)';
  ctx.beginPath();
  ctx.ellipse(-1.6 - sway, -24.4, 1.8, 1.2, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(2.2 + sway, -23.8, 1.4, 1.0, 0.5, 0, Math.PI * 2);
  ctx.fill();

  // 两点猩红眼芒（出手后更亮）
  const eyeGlow = acted ? 1 : 0.55;
  ctx.fillStyle = `rgba(255, 46, 46, ${(0.35 * eyeGlow).toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(-0.55 + sway * 0.5, -22.8, 1.15, 0, Math.PI * 2);
  ctx.arc(0.95 + sway * 0.5, -22.8, 1.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(255, 90, 70, ${eyeGlow.toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(-0.55 + sway * 0.5, -22.8, 0.5, 0, Math.PI * 2);
  ctx.arc(0.95 + sway * 0.5, -22.8, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.restore();
}
