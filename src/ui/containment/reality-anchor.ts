/**
 * 收容扩展 · 现实稳定锚（`reality-anchor` 固定建筑 / `reality-anchor-cart` 装车机动形态）。
 *
 * 参考 SCP 基金会「斯克兰顿现实稳定锚（Scranton Reality Anchor, SRA）」经典工业设定：
 * - 固定建筑态（`reality-anchor`）：重型铅钢工业底座 + 基金会黄黑警示边缘 + 四向液压地脚锚爪 +
 *   双铜质稳场电磁线圈 + 中央幽蓝休谟（Hume）稳定核心与脉冲稳场环；
 * - 废墟态：读取 `opts.unit.custom['reality-anchor:ruined']` 或 `opts.hp <= 0`，自动切换为
 *   核心熄灭、支架倾斜折断、焦黑碎块散落的废墟外观（提示玩家走上去可重建）；
 * - 可移动态（`reality-anchor-cart`）：重型 6 轮军用工业拖车底座承载紧凑型 SRA 核心，兼顾载具轮廓与家族辨识。
 *
 * 坐标系约定：原点 = 脚底中心，1 倍大小，y 向上为负，朝右画（`opts.facing` ±1 镜像），西北受光。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { poly, strokeSeg } from '../angled-units-era1.ts';

const SRA = {
  steelLit: '#9aa4b0',
  steelMid: '#64707d',
  steelShade: '#3b444f',
  steelDark: '#232931',
  copperLit: '#d9914e',
  copperMid: '#a8642c',
  copperShade: '#693c18',
  warnYellow: '#eab308',
  warnBlack: '#18181b',
  humeCore: '#e0f2fe',
  humeBright: '#38bdf8',
  humeGlow: 'rgba(56, 189, 248, 0.34)',
  humeRing: 'rgba(125, 211, 252, 0.65)',
  tire: '#1f2328',
  rim: '#7e8894',
  ruinChar: '#2c2927',
  ruinAsh: '#57524d',
  edge: 'rgba(15, 18, 24, 0.88)',
} as const;

interface AnchorUnitLike {
  hp?: number;
  custom?: Record<string, unknown>;
}

function isRuinedAnchor(opts: AngledUnitPaintOpts): boolean {
  const u = opts.unit as AnchorUnitLike | undefined;
  if (u?.custom?.['reality-anchor:ruined']) return true;
  if (u?.custom?.['containment:ruined']) return true;
  if (typeof opts.hp === 'number' && opts.hp <= 0) return true;
  return false;
}

function drawHazardStripe(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = SRA.warnYellow;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = SRA.warnBlack;
  for (let sx = x - h; sx < x + w + h; sx += 3.2) {
    ctx.beginPath();
    ctx.moveTo(sx, y + h);
    ctx.lineTo(sx + 1.5, y + h);
    ctx.lineTo(sx + 1.5 + h, y);
    ctx.lineTo(sx + h, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = SRA.edge;
  ctx.lineWidth = 0.45;
  ctx.strokeRect(x, y, w, h);
}

/** 固定建筑形态：`reality-anchor`（含废墟态） */
export function paintRealityAnchor(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = SRA;
  const t = opts.time ?? 0;
  const ruined = isRuinedAnchor(opts);
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.8);

  ctx.save();
  ctx.scale(opts.facing, 1);

  // 1. 地面投影与休谟稳定微光地环
  ctx.fillStyle = 'rgba(14, 18, 24, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0.6, 0.8, 9.2, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!ruined) {
    ctx.strokeStyle = `rgba(56, 189, 248, ${(0.24 + pulse * 0.28).toFixed(2)})`;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(0, 0.3, 8.8 + pulse * 1.1, 3.2 + pulse * 0.4, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 2. 四向重型液压地脚锚爪
  poly(ctx, [[-8.6, 0.2], [-6.2, -3.4], [-4.5, -2.6], [-6.8, 0.8]], C.steelShade, C.edge, 0.5);
  poly(ctx, [[8.6, 0.2], [6.2, -3.4], [4.5, -2.6], [6.8, 0.8]], C.steelDark, C.edge, 0.5);
  poly(ctx, [[-6.2, -3.4], [-5.2, -3.4], [-7.4, 0.3], [-8.4, 0.2]], C.steelLit);

  // 3. 主铅钢工业底座
  poly(ctx, [[-6.8, -0.5], [6.8, -0.5], [5.8, -5.6], [-5.8, -5.6]], ruined ? C.ruinChar : C.steelMid, C.edge, 0.55);
  poly(ctx, [[-6.8, -0.5], [0.2, -0.5], [-0.4, -5.6], [-5.8, -5.6]], ruined ? C.ruinAsh : C.steelLit);
  poly(ctx, [[0.2, -0.5], [6.8, -0.5], [5.8, -5.6], [-0.4, -5.6]], ruined ? C.ruinChar : C.steelShade);

  // 黄黑警示条带
  drawHazardStripe(ctx, -5.2, -2.6, 10.4, 1.5);

  if (ruined) {
    // ── 废墟态：折断倾斜线圈 + 裂开暗核心 + 散落碎块 ──
    ctx.save();
    ctx.rotate(-0.22);
    poly(ctx, [[-3.6, -5.2], [-1.2, -5.2], [-0.8, -14.8], [-3.2, -14.8]], C.ruinAsh, C.edge, 0.55);
    strokeSeg(ctx, -3.4, -8.2, -1.0, -8.2, C.copperShade, 1.1);
    strokeSeg(ctx, -3.3, -11.0, -0.9, -11.0, C.copperShade, 1.1);
    ctx.restore();

    ctx.save();
    ctx.rotate(0.38);
    poly(ctx, [[0.6, -4.6], [2.8, -4.6], [3.2, -11.4], [1.0, -11.4]], C.ruinChar, C.edge, 0.55);
    ctx.restore();

    // 熄灭裂纹核心
    ctx.fillStyle = '#18181b';
    ctx.strokeStyle = C.edge;
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.arc(0, -9.2, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    strokeSeg(ctx, -1.4, -10.4, 1.2, -8.0, '#71717a', 0.65);

    // 散落金属碎石
    poly(ctx, [[-4.8, 0.6], [-2.8, 0.1], [-2.2, 1.2], [-4.5, 1.3]], C.ruinAsh, C.edge, 0.45);
    poly(ctx, [[2.6, 0.4], [5.1, 0.0], [5.6, 1.1], [3.0, 1.3]], C.ruinChar, C.edge, 0.45);

    // 残烟缕
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-0.4, -12.2);
    ctx.quadraticCurveTo(-2.2, -16.4, 0.8, -20.2);
    ctx.stroke();

    ctx.restore();
    return;
  }

  // ── 正常运转态 ──
  // 4. 左右双侧铅钢支架与粗铜电磁稳场线圈柱
  for (const side of [-1, 1] as const) {
    const x0 = side * 4.4;
    const x1 = side * 2.1;
    poly(
      ctx,
      [[x0, -5.6], [x1, -5.6], [side * 1.8, -19.2], [side * 3.8, -19.2]],
      side < 0 ? C.steelLit : C.steelShade,
      C.edge,
      0.55,
    );
    // 缠绕铜线圈（4 匝）
    for (let i = 0; i < 4; i += 1) {
      const cy = -8.2 - i * 2.7;
      strokeSeg(ctx, x0 * 0.94, cy, x1 * 0.96, cy, side < 0 ? C.copperLit : C.copperMid, 1.35);
      strokeSeg(ctx, x0 * 0.94, cy + 0.55, x1 * 0.96, cy + 0.55, C.copperShade, 0.45);
    }
  }

  // 顶部稳场横梁与避雷针/校准天线
  poly(ctx, [[-4.4, -19.2], [4.4, -19.2], [3.5, -21.2], [-3.5, -21.2]], C.steelMid, C.edge, 0.55);
  poly(ctx, [[-4.4, -19.2], [0.2, -19.2], [0.0, -21.2], [-3.5, -21.2]], C.steelLit);
  strokeSeg(ctx, 0, -21.2, 0, -25.0, C.steelLit, 0.95);
  ctx.fillStyle = C.humeBright;
  ctx.beginPath();
  ctx.arc(0, -25.2, 1.05 + pulse * 0.25, 0, Math.PI * 2);
  ctx.fill();

  // 5. 中央幽蓝休谟稳定核心（核心球 + 外围精密陀螺环）
  const coreY = -12.6;
  const glow = ctx.createRadialGradient(0, coreY, 0.6, 0, coreY, 6.2 + pulse * 1.2);
  glow.addColorStop(0, 'rgba(224, 242, 254, 0.95)');
  glow.addColorStop(0.35, 'rgba(56, 189, 248, 0.58)');
  glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, coreY, 6.4 + pulse * 1.2, 0, Math.PI * 2);
  ctx.fill();

  // 交叉陀螺稳场环
  ctx.save();
  ctx.translate(0, coreY);
  ctx.strokeStyle = C.humeRing;
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.ellipse(0, 0, 4.1, 1.5, 0.45 + Math.sin(t * 1.6) * 0.15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, 0, 4.1, 1.5, -0.45 - Math.sin(t * 1.6) * 0.15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 实体中心球
  ctx.fillStyle = C.humeBright;
  ctx.strokeStyle = C.humeCore;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.arc(0, coreY, 2.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = C.humeCore;
  ctx.beginPath();
  ctx.arc(-0.6, coreY - 0.7, 0.85, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/** 可移动装车形态：`reality-anchor-cart` */
export function paintRealityAnchorCart(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = SRA;
  const t = opts.time ?? 0;
  const pulse = 0.5 + 0.5 * Math.sin(t * 3.1);

  ctx.save();
  ctx.scale(opts.facing, 1);

  // 1. 地面投影与轻微休谟稳场波纹（半径 1 格光环视觉暗示）
  ctx.fillStyle = 'rgba(14, 18, 24, 0.44)';
  ctx.beginPath();
  ctx.ellipse(0.4, 0.8, 9.6, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = `rgba(56, 189, 248, ${(0.22 + pulse * 0.24).toFixed(2)})`;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.ellipse(0, 0.4, 9.2 + pulse * 0.8, 3.1 + pulse * 0.3, 0, 0, Math.PI * 2);
  ctx.stroke();

  // 2. 重型军用平板车底盘 + 车头防撞杠
  poly(ctx, [[-8.4, -3.2], [8.6, -3.2], [9.2, -6.2], [-8.0, -6.2]], C.steelShade, C.edge, 0.55);
  poly(ctx, [[-8.0, -6.2], [9.2, -6.2], [8.2, -7.2], [-7.2, -7.2]], C.steelLit, C.edge, 0.5);

  // 车头小型驾驶/电控舱（靠右侧车头方向）
  poly(ctx, [[3.6, -6.2], [8.6, -6.2], [7.8, -11.4], [3.8, -11.4]], C.steelMid, C.edge, 0.55);
  poly(ctx, [[3.8, -11.4], [7.8, -11.4], [6.8, -12.0], [3.8, -12.0]], C.steelLit, C.edge, 0.45);
  // 驾驶舱防弹观察窗
  poly(ctx, [[5.4, -10.5], [7.7, -10.5], [8.0, -8.3], [5.4, -8.3]], '#1e3a5f', C.edge, 0.45);
  strokeSeg(ctx, 5.8, -10.0, 6.9, -9.0, 'rgba(186, 230, 253, 0.65)', 0.55);

  // 车尾与车底警示条
  drawHazardStripe(ctx, -7.4, -5.2, 10.6, 1.35);

  // 3. 车斗上固定的紧凑型斯克兰顿现实稳定锚
  poly(ctx, [[-6.8, -7.0], [2.4, -7.0], [1.8, -15.6], [-6.2, -15.6]], C.steelDark, C.edge, 0.55);
  // 两侧铜稳场线圈架
  poly(ctx, [[-6.4, -7.2], [-4.4, -7.2], [-4.2, -16.2], [-6.0, -16.2]], C.steelLit, C.edge, 0.5);
  poly(ctx, [[0.0, -7.2], [2.0, -7.2], [1.8, -16.2], [0.0, -16.2]], C.steelShade, C.edge, 0.5);
  for (let i = 0; i < 3; i += 1) {
    const cy = -9.0 - i * 2.4;
    strokeSeg(ctx, -6.2, cy, -4.3, cy, C.copperLit, 1.2);
    strokeSeg(ctx, 0.1, cy, 1.9, cy, C.copperMid, 1.2);
  }
  // 顶部固定横梁与短天线
  poly(ctx, [[-6.2, -16.0], [2.0, -16.0], [1.4, -17.4], [-5.6, -17.4]], C.steelLit, C.edge, 0.5);
  strokeSeg(ctx, -2.1, -17.4, -2.1, -20.2, C.steelLit, 0.85);
  ctx.fillStyle = C.humeBright;
  ctx.beginPath();
  ctx.arc(-2.1, -20.4, 0.9, 0, Math.PI * 2);
  ctx.fill();

  // 车斗中央幽蓝休谟核心
  const cx = -2.1;
  const cy = -11.8;
  const glow = ctx.createRadialGradient(cx, cy, 0.4, cx, cy, 4.8 + pulse * 0.9);
  glow.addColorStop(0, 'rgba(224, 242, 254, 0.92)');
  glow.addColorStop(0.4, 'rgba(56, 189, 248, 0.52)');
  glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 4.8 + pulse * 0.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = C.humeBright;
  ctx.strokeStyle = C.humeCore;
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.arc(cx, cy, 1.95, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 4. 三组重型橡胶轮胎（6×6 装甲运输底盘）
  for (const wx of [-5.8, -0.8, 5.8]) {
    ctx.fillStyle = C.tire;
    ctx.strokeStyle = C.edge;
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.arc(wx, -2.1, 2.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = C.rim;
    ctx.beginPath();
    ctx.arc(wx, -2.1, 0.95, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
