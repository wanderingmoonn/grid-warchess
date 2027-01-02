/**
 * 地上落地物品的内置矢量小图美术库（2027-01-02）。
 *
 * 覆盖范围：
 *   1. 全部 10 件收容物落地物品（每件独立精绘：万能药瓶 / 最锋利的法棍 / 甜味空气糖 /
 *      占据面具 / 烤面包机 / 绝对排斥动力装甲 / 单兵现实稳定锚 / 弹力球 / 资料卷 / 心脏）；
 *   2. 全部 43 件核心/远征装备与补给（兵器 / 盾甲 / 医疗 / 侦察 / 圣物 / 押运封条 / 钥匙 / 许可）；
 *   3. 修真丹药（回春/聚灵/护体）与全部 `book:*` 藏书古籍；
 *   4. 时代 7/8 装甲与聚变模块化武装箱（按主武/副武/装甲/背包/系统/设备区分外观）。
 *
 * 设计约定：
 *   - 同步 Canvas 2D 绘制，首帧即清晰呈现，无异步图片闪烁，兼容斜俯视与平面棋盘；
 *   - 统一归一化坐标系 `[-10, 10] × [-10, 10]`（原点 = 图标中心，按 `size / 20` 缩放）；
 *   - 底部自带柔和贴地投影与暗色细描边，在浅色平原与漆黑死境巢穴上均具备高辨识度。
 */

export type FloorDropIconPainter = (ctx: CanvasRenderingContext2D) => void;

const EDGE = 'rgba(18, 13, 10, 0.86)';

function shadow(ctx: CanvasRenderingContext2D, rx = 6.8, ry = 2.4, y = 7.4): void {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function poly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  fill: string,
  stroke?: string,
  lw = 0.85,
): void {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i]![0], pts[i]![1]);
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

function seg(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stroke: string,
  lw = 1.1,
): void {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color = '#ffffff'): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - r, y);
  ctx.lineTo(x + r, y);
  ctx.moveTo(x, y - r);
  ctx.lineTo(x, y + r);
  ctx.stroke();
}

/* ================================================================== */
/* 一、全部 10 件收容物落地物品（每件独立精绘）                         */
/* ================================================================== */

function paintOmnipotentPotion(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 5.6, 2.0, 7.6);
  // 柔和翡翠金光晕
  const g = ctx.createRadialGradient(0, 1.5, 1, 0, 1.5, 8.8);
  g.addColorStop(0, 'rgba(52, 211, 153, 0.42)');
  g.addColorStop(1, 'rgba(52, 211, 153, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 1.5, 8.8, 0, Math.PI * 2);
  ctx.fill();
  // 瓶腹（圆润琉璃瓶）
  ctx.fillStyle = '#065f46';
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.arc(0, 2.2, 5.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 瓶内翡翠金光药液
  ctx.fillStyle = '#34d399';
  ctx.beginPath();
  ctx.arc(0, 2.4, 4.4, 0.15, Math.PI - 0.15);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#a7f3d0';
  ctx.beginPath();
  ctx.ellipse(0, 1.8, 4.2, 1.25, 0, 0, Math.PI * 2);
  ctx.fill();
  // 瓶颈与鎏金颈环
  poly(ctx, [[-2.0, -2.6], [2.0, -2.6], [1.7, -5.8], [-1.7, -5.8]], '#d1fae5', EDGE, 0.8);
  poly(ctx, [[-2.5, -5.0], [2.5, -5.0], [2.5, -3.7], [-2.5, -3.7]], '#f59e0b', EDGE, 0.65);
  // 软木塞
  poly(ctx, [[-1.5, -5.8], [1.5, -5.8], [1.9, -8.2], [-1.9, -8.2]], '#b4783c', EDGE, 0.75);
  // 琉璃高光与治愈星芒
  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.beginPath();
  ctx.ellipse(-2.1, 0.8, 1.1, 2.2, -0.35, 0, Math.PI * 2);
  ctx.fill();
  sparkle(ctx, 4.2, -3.6, 1.8, '#fef08a');
}

function paintSharpestBaguette(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 7.2, 2.2, 7.2);
  ctx.save();
  ctx.rotate(-0.68);
  // 金褐法棍本体（斜置如利刃）
  ctx.fillStyle = '#d98a36';
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.ellipse(0, 0, 9.2, 3.0, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 焦香受光上脊与暗腹
  ctx.fillStyle = '#f6c36b';
  ctx.beginPath();
  ctx.ellipse(-0.4, -0.8, 7.8, 1.4, 0, 0, Math.PI * 2);
  ctx.fill();
  // 三道经典法棍斜切烤纹
  seg(ctx, -4.6, -2.0, -2.6, 1.4, '#8c4a12', 1.0);
  seg(ctx, -0.8, -2.2, 1.2, 1.5, '#8c4a12', 1.0);
  seg(ctx, 3.0, -2.0, 4.8, 1.3, '#8c4a12', 1.0);
  // 「世界最锋利」冷冽金属刀锋反光刃线！
  seg(ctx, -8.5, -1.6, 8.6, -1.6, '#f8fafc', 1.05);
  ctx.restore();
  sparkle(ctx, 5.4, -5.2, 2.3, '#ffffff');
  sparkle(ctx, -5.2, 3.8, 1.4, '#e0f2fe');
}

function paintSweetAirCandy(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 6.2, 2.1, 7.2);
  ctx.save();
  ctx.rotate(-0.32);
  // 两侧拧结的半透明玻璃纸糖纸翼
  poly(ctx, [[-4.2, 0], [-8.8, -3.4], [-7.8, 0], [-8.8, 3.4]], 'rgba(186, 230, 253, 0.85)', '#0284c7', 0.75);
  poly(ctx, [[4.2, 0], [8.8, -3.4], [7.8, 0], [8.8, 3.4]], 'rgba(186, 230, 253, 0.85)', '#0284c7', 0.75);
  // 冰蓝空气硬糖主体
  const g = ctx.createRadialGradient(-1.4, -1.4, 0.8, 0, 0, 5.2);
  g.addColorStop(0, '#f0f9ff');
  g.addColorStop(0.5, '#7dd3fc');
  g.addColorStop(1, '#0284c7');
  ctx.fillStyle = g;
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.ellipse(0, 0, 4.9, 3.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 螺旋甜彩条纹
  seg(ctx, -2.4, -2.8, 0.2, 2.9, 'rgba(255,255,255,0.75)', 1.15);
  seg(ctx, 0.8, -3.1, 3.0, 2.2, 'rgba(244,114,182,0.58)', 1.0);
  ctx.restore();
  sparkle(ctx, -2.4, -4.6, 1.6, '#ffffff');
}

function paintPossessionMask(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 5.8, 2.0, 7.6);
  // 苍白陶瓷戏剧面具轮廓
  ctx.fillStyle = '#f1efe8';
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.moveTo(-5.8, -6.4);
  ctx.quadraticCurveTo(0, -8.4, 5.8, -6.4);
  ctx.quadraticCurveTo(6.8, 1.2, 4.2, 5.4);
  ctx.quadraticCurveTo(0, 8.2, -4.2, 5.4);
  ctx.quadraticCurveTo(-6.8, 1.2, -5.8, -6.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 右侧微阴影
  ctx.fillStyle = 'rgba(148, 138, 126, 0.28)';
  ctx.beginPath();
  ctx.moveTo(0, -7.4);
  ctx.quadraticCurveTo(6.4, -5.6, 5.2, 3.4);
  ctx.quadraticCurveTo(2.4, 6.8, 0, 7.2);
  ctx.closePath();
  ctx.fill();
  // 漆黑空洞双眼与夸张戏剧笑口
  ctx.fillStyle = '#09070c';
  ctx.beginPath();
  ctx.ellipse(-2.3, -1.8, 1.45, 1.15, -0.2, 0, Math.PI * 2);
  ctx.ellipse(2.3, -1.8, 1.45, 1.15, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-3.2, 2.1);
  ctx.quadraticCurveTo(0, 5.4, 3.2, 2.1);
  ctx.quadraticCurveTo(0, 3.2, -3.2, 2.1);
  ctx.closePath();
  ctx.fill();
  // 从眼角垂滴的黏稠腐蚀黑液
  seg(ctx, -2.5, -0.6, -2.8, 3.4, '#111015', 1.05);
  seg(ctx, 2.5, -0.6, 2.9, 4.6, '#111015', 1.05);
  ctx.fillStyle = '#111015';
  ctx.beginPath();
  ctx.arc(2.9, 6.2, 1.0, 0, Math.PI * 2);
  ctx.fill();
}

function paintToaster(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 7.2, 2.2, 7.2);
  // 探出的两片焦黄吐司面包
  poly(ctx, [[-4.8, -1.8], [-4.5, -7.2], [-1.0, -7.8], [0.8, -7.2], [0.8, -1.8]], '#e2a34c', EDGE, 0.75);
  poly(ctx, [[-0.2, -1.8], [0.2, -6.5], [3.2, -7.1], [5.0, -6.4], [5.0, -1.8]], '#cc8732', EDGE, 0.75);
  // 复古银铬圆角烤面包机机身
  ctx.fillStyle = '#cbd5e1';
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.roundRect(-7.2, -2.8, 14.4, 9.2, [3.2, 3.2, 1.2, 1.2]);
  ctx.fill();
  ctx.stroke();
  // 金属高光带与暗底脚
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-5.8, -1.6, 3.2, 6.6);
  poly(ctx, [[-6.8, 5.2], [6.8, 5.2], [6.2, 6.8], [-6.2, 6.8]], '#334155', EDGE, 0.65);
  // 右侧压杆与橙红加热指示灯
  seg(ctx, 7.2, 1.2, 8.8, 1.2, '#1e293b', 1.6);
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.arc(4.0, 2.2, 1.25, 0, Math.PI * 2);
  ctx.fill();
}

function paintRepulsePowerArmor(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 6.8, 2.2, 7.6);
  // 外围青紫色六边形「绝对排斥」力场环
  ctx.strokeStyle = '#38bdf8';
  ctx.fillStyle = 'rgba(139, 92, 246, 0.22)';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3 - Math.PI / 6;
    const px = Math.cos(a) * 8.6;
    const py = Math.sin(a) * 8.6 - 0.3;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 银白重型动力装甲胸甲与肩甲
  poly(ctx, [[-6.0, -3.4], [-2.8, -5.8], [2.8, -5.8], [6.0, -3.4], [4.6, 5.4], [0, 6.8], [-4.6, 5.4]], '#e2e8f0', EDGE, 0.9);
  poly(ctx, [[0, -5.6], [5.8, -3.2], [4.4, 5.2], [0, 6.6]], '#94a3b8');
  // 动力头盔面罩与胸口青紫排斥核
  poly(ctx, [[-2.4, -7.2], [2.4, -7.2], [2.8, -4.4], [-2.8, -4.4]], '#f8fafc', EDGE, 0.75);
  seg(ctx, -1.6, -5.6, 1.6, -5.6, '#38bdf8', 1.3);
  ctx.fillStyle = '#a855f7';
  ctx.strokeStyle = '#e0f2fe';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.arc(0, 0.6, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function paintPersonalRealityAnchor(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 6.6, 2.2, 7.5);
  // 便携黄铜现实稳定锚底座与提手
  poly(ctx, [[-6.2, 6.2], [6.2, 6.2], [5.2, 3.0], [-5.2, 3.0]], '#52525b', EDGE, 0.85);
  poly(ctx, [[-4.8, 3.0], [4.8, 3.0], [4.2, -4.4], [-4.2, -4.4]], '#b48a3e', EDGE, 0.85);
  ctx.strokeStyle = '#3f3f46';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(0, -4.4, 2.6, Math.PI, 0);
  ctx.stroke();
  // 休谟场稳定陀螺环与青绿核心
  ctx.strokeStyle = '#2dd4bf';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.ellipse(0, -0.6, 3.8, 1.7, 0.45, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, -0.6, 3.8, 1.7, -0.45, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#99f6e4';
  ctx.beginPath();
  ctx.arc(0, -0.6, 1.5, 0, Math.PI * 2);
  ctx.fill();
}

function paintBouncyBallItem(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 5.4, 1.9, 7.6);
  // 底部弹性波纹环
  ctx.strokeStyle = 'rgba(248, 113, 113, 0.72)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.ellipse(0, 6.8, 6.4, 1.8, 0, 0, Math.PI * 2);
  ctx.stroke();
  // 亮绯红高光弹力球
  const g = ctx.createRadialGradient(-2.4, -2.8, 0.8, 0, -0.5, 6.6);
  g.addColorStop(0, '#fecaca');
  g.addColorStop(0.32, '#ef4444');
  g.addColorStop(1, '#7f1d1d');
  ctx.fillStyle = g;
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.arc(0, -0.4, 6.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 橡胶球弧形高光
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.beginPath();
  ctx.ellipse(-2.3, -2.8, 1.8, 1.0, -0.6, 0, Math.PI * 2);
  ctx.fill();
}

function paintDossier(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 6.8, 2.2, 7.5);
  ctx.save();
  ctx.rotate(-0.1);
  // 背面牛皮纸文件夹舌页
  poly(ctx, [[-6.4, -7.2], [-1.0, -7.2], [0.2, -5.6], [6.4, -5.6], [6.4, 6.2], [-6.4, 6.2]], '#b58d52', EDGE, 0.85);
  // 内部微露的白色机密纸张
  poly(ctx, [[-5.2, -5.0], [5.4, -5.0], [5.4, 5.2], [-5.2, 5.2]], '#f8fafc', EDGE, 0.65);
  // 黑色涂黑机密条（经典 SCP [数据删除] 视觉）
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-3.8, -3.2, 6.4, 1.4);
  ctx.fillRect(-3.8, -0.6, 7.6, 1.4);
  ctx.fillRect(-3.8, 2.0, 4.8, 1.4);
  // 醒目猩红绝密印章
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 1.0;
  ctx.strokeRect(0.2, 0.8, 4.6, 3.2);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(1.0, 1.8, 3.0, 1.1);
  ctx.restore();
}

function paintDeathHeart(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 5.6, 2.0, 7.6);
  // 暗紫死境寒雾外晕
  const g = ctx.createRadialGradient(0, 0.5, 1, 0, 0.5, 8.6);
  g.addColorStop(0, 'rgba(185, 28, 28, 0.45)');
  g.addColorStop(1, 'rgba(88, 28, 135, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0.5, 8.6, 0, Math.PI * 2);
  ctx.fill();
  // 顶部主动脉分支管
  poly(ctx, [[-2.0, -4.6], [-0.4, -4.6], [-0.6, -8.2], [-2.5, -7.8]], '#7f1d1d', EDGE, 0.7);
  poly(ctx, [[0.8, -4.4], [2.6, -4.4], [3.4, -7.4], [1.6, -7.8]], '#991b1b', EDGE, 0.7);
  // 鲜红解剖形态心脏主体
  ctx.fillStyle = '#b91c1c';
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.moveTo(0, -4.2);
  ctx.bezierCurveTo(-5.8, -6.4, -7.6, 0.8, -0.4, 6.8);
  ctx.bezierCurveTo(7.2, 1.4, 6.4, -5.8, 0, -4.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 暗黑冠状血管纹与湿润反光
  seg(ctx, -0.4, -3.2, -1.6, 2.2, '#450a0a', 0.85);
  seg(ctx, -0.8, -0.6, 2.4, 1.4, '#450a0a', 0.75);
  ctx.fillStyle = 'rgba(254, 202, 202, 0.65)';
  ctx.beginPath();
  ctx.ellipse(-2.5, -1.6, 1.1, 1.9, -0.4, 0, Math.PI * 2);
  ctx.fill();
}

/* ================================================================== */
/* 二、核心与远征装备 / 兵器 / 盾甲 / 补给 / 圣物 / 钥匙 / 许可         */
/* ================================================================== */

function paintSword(ctx: CanvasRenderingContext2D, blade = '#e2e8f0', guard = '#d97706', glow?: string): void {
  shadow(ctx, 6.0, 2.0, 7.6);
  if (glow) {
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 8.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.rotate(0.76);
  poly(ctx, [[-1.5, 2.6], [1.5, 2.6], [1.2, -6.2], [0, -8.8], [-1.2, -6.2]], blade, EDGE, 0.85);
  seg(ctx, 0, 2.2, 0, -7.2, '#ffffff', 0.65);
  poly(ctx, [[-4.2, 2.2], [4.2, 2.2], [3.6, 3.8], [-3.6, 3.8]], guard, EDGE, 0.75);
  poly(ctx, [[-1.0, 3.8], [1.0, 3.8], [1.0, 7.2], [-1.0, 7.2]], '#6b4423', EDGE, 0.75);
  ctx.fillStyle = guard;
  ctx.beginPath();
  ctx.arc(0, 7.6, 1.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function paintAxe(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 6.0, 2.0, 7.6);
  ctx.save();
  ctx.rotate(-0.6);
  poly(ctx, [[-1.1, -7.4], [1.1, -7.4], [1.2, 7.8], [-1.2, 7.8]], '#8b5a2b', EDGE, 0.8);
  poly(ctx, [[0.8, -6.4], [6.6, -7.8], [7.2, -2.0], [5.8, 0.4], [0.8, -1.6]], '#cbd5e1', EDGE, 0.9);
  seg(ctx, 6.0, -7.2, 6.6, -1.6, '#ffffff', 0.85);
  ctx.restore();
}

function paintPolearm(ctx: CanvasRenderingContext2D, headColor = '#cbd5e1', accent = '#dc2626', style: 'spear' | 'halberd' | 'lance' | 'sovereign' = 'spear'): void {
  shadow(ctx, 6.4, 2.0, 7.6);
  ctx.save();
  ctx.rotate(0.76);
  poly(ctx, [[-0.9, -4.0], [0.9, -4.0], [0.9, 8.4], [-0.9, 8.4]], style === 'sovereign' ? '#92400e' : '#7c4d25', EDGE, 0.75);
  if (style === 'lance') {
    poly(ctx, [[-2.4, 2.2], [2.4, 2.2], [0, -9.0]], headColor, EDGE, 0.9);
    poly(ctx, [[-3.6, 2.2], [3.6, 2.2], [2.8, 3.6], [-2.8, 3.6]], accent, EDGE, 0.75);
  } else {
    poly(ctx, [[-1.8, -3.2], [1.8, -3.2], [0, -9.2]], headColor, EDGE, 0.85);
    if (style === 'halberd' || style === 'sovereign') {
      poly(ctx, [[1.2, -5.6], [5.8, -6.2], [5.0, -1.8], [1.2, -2.6]], headColor, EDGE, 0.8);
      if (style === 'sovereign') {
        poly(ctx, [[-1.2, -5.2], [-4.8, -4.0], [-1.2, -2.6]], '#fbbf24', EDGE, 0.75);
      }
    }
    // 红缨/鎏金缨穗
    poly(ctx, [[-2.0, -3.2], [2.0, -3.2], [2.5, -0.8], [-2.5, -0.8]], accent, EDGE, 0.6);
  }
  ctx.restore();
}

function paintBow(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 6.0, 2.0, 7.6);
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 2.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(-1.8, 0, 7.0, -1.15, 1.15);
  ctx.stroke();
  seg(ctx, 1.0, -6.4, 1.0, 6.4, '#e5e7eb', 0.75);
  // 搭在弦上的羽箭
  seg(ctx, -5.6, 0, 7.4, 0, '#d97706', 1.1);
  poly(ctx, [[6.0, -1.8], [8.6, 0], [6.0, 1.8]], '#cbd5e1', EDGE, 0.65);
  poly(ctx, [[-6.8, -1.6], [-4.2, 0], [-6.8, 1.6]], '#ef4444');
}

function paintSling(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 5.6, 1.9, 7.4);
  ctx.strokeStyle = '#a16207';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, -1.0, 5.8, 0.3, Math.PI * 1.45);
  ctx.stroke();
  ctx.fillStyle = '#94a3b8';
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.arc(2.6, 2.6, 3.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(1.5, 1.5, 1.0, 0, Math.PI * 2);
  ctx.fill();
}

function paintFirearm(ctx: CanvasRenderingContext2D, modern: boolean): void {
  shadow(ctx, 7.0, 2.0, 7.2);
  ctx.save();
  ctx.rotate(-0.55);
  if (modern) {
    poly(ctx, [[-7.6, -1.2], [7.8, -1.2], [7.8, 1.0], [-7.6, 1.0]], '#334155', EDGE, 0.85);
    poly(ctx, [[-8.6, -1.0], [-4.8, -1.0], [-5.2, 2.4], [-8.6, 2.8]], '#1e293b', EDGE, 0.8);
    poly(ctx, [[0.0, 1.0], [2.2, 1.0], [2.8, 4.6], [0.8, 4.6]], '#475569', EDGE, 0.75);
    poly(ctx, [[-2.0, -3.0], [2.6, -3.0], [2.6, -1.2], [-2.0, -1.2]], '#64748b', EDGE, 0.65);
  } else {
    poly(ctx, [[-8.4, 0.0], [2.8, -1.2], [2.8, 1.0], [-8.0, 3.2]], '#8b5a2b', EDGE, 0.85);
    poly(ctx, [[-3.0, -1.8], [8.4, -1.8], [8.4, -0.2], [-3.0, -0.2]], '#94a3b8', EDGE, 0.8);
  }
  ctx.restore();
}

function paintCannonPart(ctx: CanvasRenderingContext2D, rail: boolean): void {
  shadow(ctx, 6.8, 2.1, 7.4);
  ctx.save();
  ctx.rotate(-0.52);
  poly(
    ctx,
    [[-7.8, -2.6], [7.6, -1.9], [7.6, 1.9], [-7.8, 2.6]],
    rail ? '#334155' : '#926c38',
    EDGE,
    0.9,
  );
  if (rail) {
    seg(ctx, -6.2, 0, 7.0, 0, '#38bdf8', 1.45);
    seg(ctx, -5.6, -1.6, 6.4, -1.2, '#cbd5e1', 0.65);
  } else {
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
    ctx.stroke();
    seg(ctx, -3.0, 0, 3.0, 0, '#fef08a', 0.7);
    seg(ctx, 0, -3.0, 0, 3.0, '#fef08a', 0.7);
  }
  ctx.restore();
}

function paintArcaneFocus(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 5.4, 2.0, 7.6);
  const g = ctx.createRadialGradient(0, -0.5, 1, 0, -0.5, 8.6);
  g.addColorStop(0, 'rgba(168, 85, 247, 0.5)');
  g.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, -0.5, 8.6, 0, Math.PI * 2);
  ctx.fill();
  poly(ctx, [[0, -8.2], [5.4, -1.0], [0, 6.8], [-5.4, -1.0]], '#a855f7', EDGE, 0.9);
  poly(ctx, [[0, -8.2], [5.4, -1.0], [0, 6.8]], '#7e22ce');
  poly(ctx, [[0, -6.2], [-3.2, -1.0], [0, 3.6]], '#e9d5ff');
  sparkle(ctx, -4.4, -5.0, 1.5, '#ffffff');
}

function paintShield(ctx: CanvasRenderingContext2D, tower: boolean, fill = '#94a3b8', rim = '#d97706'): void {
  shadow(ctx, 5.8, 2.0, 7.6);
  if (tower) {
    poly(ctx, [[-5.6, -7.2], [5.6, -7.2], [5.6, 2.2], [0, 7.4], [-5.6, 2.2]], fill, EDGE, 0.95);
    poly(ctx, [[-4.4, -6.0], [4.4, -6.0], [4.4, 1.6], [0, 5.8], [-4.4, 1.6]], '#475569', rim, 0.9);
    seg(ctx, 0, -5.4, 0, 5.2, rim, 1.15);
    seg(ctx, -3.8, -1.4, 3.8, -1.4, rim, 1.15);
  } else {
    ctx.fillStyle = fill;
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.arc(0, -0.2, 6.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = rim;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, -0.2, 5.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(0, -0.2, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintArmor(
  ctx: CanvasRenderingContext2D,
  main: string,
  shade: string,
  trim: string,
  accent?: string,
): void {
  shadow(ctx, 6.2, 2.1, 7.6);
  poly(
    ctx,
    [[-6.4, -4.4], [-2.8, -6.8], [0, -4.8], [2.8, -6.8], [6.4, -4.4], [5.0, 5.6], [0, 7.2], [-5.0, 5.6]],
    main,
    EDGE,
    0.95,
  );
  poly(ctx, [[0, -4.8], [2.8, -6.8], [6.4, -4.4], [5.0, 5.6], [0, 7.2]], shade);
  seg(ctx, -4.8, -1.8, 4.8, -1.8, trim, 1.0);
  seg(ctx, 0, -4.6, 0, 6.4, trim, 0.95);
  if (accent) {
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, 1.0, 2.0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintMedkit(ctx: CanvasRenderingContext2D, heavy: boolean): void {
  shadow(ctx, 6.6, 2.1, 7.5);
  poly(ctx, [[-2.4, -5.6], [2.4, -5.6], [2.4, -3.6], [-2.4, -3.6]], 'transparent', '#334155', 1.2);
  ctx.fillStyle = heavy ? '#14532d' : '#f8fafc';
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.roundRect(-6.8, -4.2, 13.6, 10.4, 1.8);
  ctx.fill();
  ctx.stroke();
  // 红十字标志
  const cross = heavy ? '#f87171' : '#dc2626';
  ctx.fillStyle = cross;
  ctx.fillRect(-1.5, -2.2, 3.0, 6.4);
  ctx.fillRect(-3.4, -0.4, 6.8, 2.8);
}

function paintOptics(ctx: CanvasRenderingContext2D, kind: 'binocular' | 'scope' | 'laser'): void {
  shadow(ctx, 6.2, 2.0, 7.4);
  if (kind === 'binocular') {
    poly(ctx, [[-6.2, -3.8], [-1.4, -4.8], [-1.4, 5.2], [-6.6, 4.4]], '#334155', EDGE, 0.85);
    poly(ctx, [[1.4, -4.8], [6.2, -3.8], [6.6, 4.4], [1.4, 5.2]], '#1e293b', EDGE, 0.85);
    seg(ctx, -1.6, -1.0, 1.6, -1.0, '#94a3b8', 1.8);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(-4.0, 3.8, 1.8, 0, Math.PI * 2);
    ctx.arc(4.0, 3.8, 1.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'scope') {
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.arc(0, 0, 6.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
    ctx.fill();
    seg(ctx, -5.0, 0, 5.0, 0, '#0f172a', 0.85);
    seg(ctx, 0, -5.0, 0, 5.0, '#0f172a', 0.85);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, 0, 1.1, 0, Math.PI * 2);
    ctx.fill();
  } else {
    poly(ctx, [[-6.8, -3.6], [6.8, -3.6], [6.8, 4.2], [-6.8, 4.2]], '#3f6212', EDGE, 0.9);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-2.6, 0.2, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(3.2, 0.2, 1.8, 0, Math.PI * 2);
    ctx.fill();
    seg(ctx, 5.2, 0.2, 9.0, 0.2, '#f87171', 1.1);
  }
}

function paintSupplyPack(ctx: CanvasRenderingContext2D, fill: string, strap: string): void {
  shadow(ctx, 6.4, 2.1, 7.5);
  ctx.fillStyle = fill;
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.roundRect(-6.4, -4.4, 12.8, 10.6, 2.2);
  ctx.fill();
  ctx.stroke();
  seg(ctx, -6.2, -0.4, 6.2, -0.4, strap, 1.4);
  seg(ctx, -2.4, -4.4, -2.4, 6.0, strap, 1.1);
  seg(ctx, 2.4, -4.4, 2.4, 6.0, strap, 1.1);
}

function paintCompass(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 5.8, 2.0, 7.6);
  ctx.fillStyle = '#d97706';
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.arc(0, 0, 6.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.arc(0, 0, 4.8, 0, Math.PI * 2);
  ctx.fill();
  poly(ctx, [[0, -4.2], [1.4, 0], [0, 0.6], [-1.4, 0]], '#dc2626');
  poly(ctx, [[0, 4.2], [1.4, 0], [0, -0.6], [-1.4, 0]], '#334155');
}

function paintAmmoPouch(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 6.0, 2.0, 7.5);
  for (let i = -1; i <= 1; i += 1) {
    const x = i * 3.6;
    poly(ctx, [[x - 1.3, 6.0], [x + 1.3, 6.0], [x + 1.3, -2.0], [x - 1.3, -2.0]], '#d97706', EDGE, 0.75);
    poly(ctx, [[x - 1.2, -2.0], [x + 1.2, -2.0], [x, -6.8]], '#cbd5e1', EDGE, 0.75);
  }
}

function paintFieldRadio(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 5.6, 2.0, 7.6);
  seg(ctx, -3.0, -3.6, -3.0, -9.2, '#e2e8f0', 1.1);
  poly(ctx, [[-5.0, -4.0], [5.0, -4.0], [5.0, 6.4], [-5.0, 6.4]], '#3f6212', EDGE, 0.9);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-3.4, -2.2, 6.8, 3.0);
  ctx.fillStyle = '#4ade80';
  ctx.fillRect(-2.6, -1.4, 4.4, 1.4);
  seg(ctx, -3.0, 3.0, 3.0, 3.0, '#14532d', 1.0);
  seg(ctx, -3.0, 4.8, 3.0, 4.8, '#14532d', 1.0);
}

function paintWhetstone(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 6.6, 2.1, 7.4);
  poly(ctx, [[-7.2, 1.8], [-1.0, -4.6], [7.2, -2.0], [1.2, 5.4]], '#94a3b8', EDGE, 0.9);
  poly(ctx, [[-7.2, 1.8], [1.2, 5.4], [1.2, 7.2], [-7.2, 3.6]], '#475569', EDGE, 0.85);
  poly(ctx, [[1.2, 5.4], [7.2, -2.0], [7.2, 0.0], [1.2, 7.2]], '#64748b', EDGE, 0.85);
  sparkle(ctx, 2.6, -4.6, 1.8, '#fde047');
}

function paintWarBanner(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 5.4, 1.9, 7.8);
  seg(ctx, -4.2, -8.2, -4.2, 7.6, '#d97706', 1.4);
  poly(ctx, [[-3.8, -7.2], [7.2, -5.2], [4.6, -1.8], [7.2, 1.6], [-3.8, 2.4]], '#dc2626', EDGE, 0.85);
  poly(ctx, [[-1.0, -4.4], [2.4, -2.6], [-1.0, -0.8]], '#fde047');
}

function paintCommandSeal(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 6.0, 2.0, 7.6);
  poly(ctx, [[-6.2, 1.6], [6.2, 1.6], [5.2, 6.4], [-5.2, 6.4]], '#f59e0b', EDGE, 0.9);
  poly(ctx, [[-3.2, -6.4], [3.2, -6.4], [4.0, 1.6], [-4.0, 1.6]], '#fbbf24', EDGE, 0.85);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(-3.6, 3.2, 7.2, 2.0);
  sparkle(ctx, 4.4, -5.0, 1.6, '#fef08a');
}

function paintJadeTalisman(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 5.2, 1.9, 7.6);
  ctx.fillStyle = '#10b981';
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.arc(0, 0.2, 6.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#064e3b';
  ctx.beginPath();
  ctx.arc(0, 0.2, 2.0, 0, Math.PI * 2);
  ctx.fill();
  seg(ctx, 0, -5.8, 0, -8.4, '#dc2626', 1.3);
  sparkle(ctx, -3.0, -2.6, 1.5, '#d1fae5');
}

function paintFusionCore(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 6.0, 2.0, 7.6);
  const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 8.6);
  g.addColorStop(0, 'rgba(56, 189, 248, 0.65)');
  g.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 8.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1e293b';
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f0f9ff';
  ctx.beginPath();
  ctx.arc(0, 0, 1.7, 0, Math.PI * 2);
  ctx.fill();
}

function paintKey(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 6.2, 1.9, 7.2);
  ctx.save();
  ctx.rotate(-0.55);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.arc(-4.6, 0, 3.1, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  seg(ctx, -1.6, 0, 7.6, 0, '#fbbf24', 2.0);
  seg(ctx, 4.2, 0, 4.2, 2.8, '#f59e0b', 1.6);
  seg(ctx, 6.6, 0, 6.6, 3.2, '#f59e0b', 1.6);
  ctx.restore();
}

function paintPermitScroll(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 6.4, 2.0, 7.4);
  ctx.save();
  ctx.rotate(-0.35);
  poly(ctx, [[-6.8, -3.6], [6.8, -3.6], [6.8, 3.6], [-6.8, 3.6]], '#fef3c7', EDGE, 0.9);
  poly(ctx, [[-7.6, -4.4], [-5.8, -4.4], [-5.8, 4.4], [-7.6, 4.4]], '#b45309', EDGE, 0.75);
  poly(ctx, [[5.8, -4.4], [7.6, -4.4], [7.6, 4.4], [5.8, 4.4]], '#b45309', EDGE, 0.75);
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(0, 0, 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function paintCargoSeal(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 6.8, 2.1, 7.5);
  poly(ctx, [[-6.8, -4.6], [6.8, -4.6], [6.8, 5.8], [-6.8, 5.8]], '#b47b3c', EDGE, 0.95);
  seg(ctx, -6.6, 0.6, 6.6, 0.6, '#dc2626', 2.0);
  ctx.fillStyle = '#ef4444';
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.arc(0, 0.6, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function paintPill(ctx: CanvasRenderingContext2D, color: string, rim: string): void {
  shadow(ctx, 5.0, 1.8, 7.5);
  const g = ctx.createRadialGradient(-1.6, -1.6, 0.6, 0, 0, 5.8);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.35, color);
  g.addColorStop(1, rim);
  ctx.fillStyle = g;
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(0, 0, 5.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  sparkle(ctx, 3.8, -4.0, 1.5, '#fef08a');
}

function paintCultivationBook(ctx: CanvasRenderingContext2D): void {
  shadow(ctx, 6.4, 2.0, 7.6);
  ctx.save();
  ctx.rotate(-0.14);
  poly(ctx, [[-5.6, -6.8], [5.8, -6.8], [5.8, 6.4], [-5.6, 6.4]], '#1e3a8a', EDGE, 0.9);
  poly(ctx, [[-5.6, -6.8], [-3.4, -6.8], [-3.4, 6.4], [-5.6, 6.4]], '#172554', EDGE, 0.7);
  // 白色竖签书名条
  poly(ctx, [[0.8, -5.0], [3.6, -5.0], [3.6, 2.4], [0.8, 2.4]], '#f8fafc', EDGE, 0.55);
  // 线装订针脚
  for (const y of [-4.2, -1.4, 1.4, 4.2]) seg(ctx, -5.2, y, -3.6, y, '#e2e8f0', 0.75);
  ctx.restore();
}

function paintArmorModule(ctx: CanvasRenderingContext2D, accent: string): void {
  shadow(ctx, 6.8, 2.1, 7.5);
  poly(ctx, [[-6.8, -4.6], [6.8, -4.6], [6.8, 5.6], [-6.8, 5.6]], '#334155', EDGE, 0.95);
  poly(ctx, [[-5.6, -3.4], [5.6, -3.4], [5.6, 4.4], [-5.6, 4.4]], '#475569');
  ctx.fillStyle = accent;
  ctx.fillRect(-4.6, -1.0, 9.2, 2.4);
  ctx.fillStyle = '#e2e8f0';
  for (const [bx, by] of [[-5.4, -3.2], [5.4, -3.2], [-5.4, 4.2], [5.4, 4.2]]) {
    ctx.beginPath();
    ctx.arc(bx, by, 0.75, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* ================================================================== */
/* 三、物品 ID → 画笔映射表                                             */
/* ================================================================== */

const EXACT_PAINTERS: Readonly<Record<string, FloorDropIconPainter>> = {
  // ── 10 件收容物落地物品 ──
  'omnipotent-potion': paintOmnipotentPotion,
  'sharpest-baguette': paintSharpestBaguette,
  'sweet-air-candy': paintSweetAirCandy,
  'possession-mask': paintPossessionMask,
  'toaster': paintToaster,
  'absolute-repulse-power-armor': paintRepulsePowerArmor,
  'personal-reality-anchor': paintPersonalRealityAnchor,
  'bouncy-ball': paintBouncyBallItem,
  'dossier': paintDossier,
  'death-heart': paintDeathHeart,

  // ── 核心/远征：兵器（14）──
  'sword': (ctx) => paintSword(ctx, '#e2e8f0', '#d97706'),
  'spirit_sword': (ctx) => paintSword(ctx, '#bae6fd', '#38bdf8', 'rgba(56,189,248,0.28)'),
  'hand_axe': paintAxe,
  'sling': paintSling,
  'spear': (ctx) => paintPolearm(ctx, '#cbd5e1', '#dc2626', 'spear'),
  'war_bow': paintBow,
  'halberd': (ctx) => paintPolearm(ctx, '#e2e8f0', '#b91c1c', 'halberd'),
  'lance_gear': (ctx) => paintPolearm(ctx, '#e2e8f0', '#f59e0b', 'lance'),
  'sovereign_blade': (ctx) => paintPolearm(ctx, '#fef08a', '#dc2626', 'sovereign'),
  'musket': (ctx) => paintFirearm(ctx, false),
  'carbine': (ctx) => paintFirearm(ctx, true),
  'howitzer_sight': (ctx) => paintCannonPart(ctx, false),
  'rail_barrel': (ctx) => paintCannonPart(ctx, true),
  'arcane_focus': paintArcaneFocus,

  // ── 核心/远征：盾甲（14）──
  'buckler': (ctx) => paintShield(ctx, false, '#a16207', '#78350f'),
  'tower_shield': (ctx) => paintShield(ctx, true, '#cbd5e1', '#f59e0b'),
  'leather': (ctx) => paintArmor(ctx, '#9a5b2c', '#713f1c', '#d97706'),
  'padded_coat': (ctx) => paintArmor(ctx, '#6b7280', '#4b5563', '#cbd5e1'),
  'mail': (ctx) => paintArmor(ctx, '#94a3b8', '#64748b', '#e2e8f0'),
  'brigandine': (ctx) => paintArmor(ctx, '#7c2d12', '#581c0c', '#cbd5e1'),
  'plate': (ctx) => paintArmor(ctx, '#cbd5e1', '#94a3b8', '#f8fafc'),
  'cuirass': (ctx) => paintArmor(ctx, '#e2e8f0', '#94a3b8', '#d97706'),
  'composite_gear': (ctx) => paintArmor(ctx, '#4d7c0f', '#365314', '#a3e635'),
  'reactive_plate': (ctx) => paintArmor(ctx, '#3f6212', '#1a2e05', '#f59e0b', '#fbbf24'),
  'aegis_plate': (ctx) => paintArmor(ctx, '#f8fafc', '#cbd5e1', '#f59e0b', '#38bdf8'),
  'titan_bulwark': (ctx) => paintArmor(ctx, '#64748b', '#334155', '#38bdf8', '#94a3b8'),
  'dragon_scale': (ctx) => paintArmor(ctx, '#991b1b', '#7f1d1d', '#fbbf24', '#f97316'),
  'reactive_frame': (ctx) => paintArmor(ctx, '#1e293b', '#0f172a', '#38bdf8', '#22d3ee'),

  // ── 核心/远征：补给、侦察、圣物与特殊（16）──
  'ration': (ctx) => paintSupplyPack(ctx, '#b47b3c', '#713f12'),
  'whetstone': paintWhetstone,
  'medkit': (ctx) => paintMedkit(ctx, false),
  'trauma_kit': (ctx) => paintMedkit(ctx, true),
  'binocular': (ctx) => paintOptics(ctx, 'binocular'),
  'scope': (ctx) => paintOptics(ctx, 'scope'),
  'laser_rangefinder': (ctx) => paintOptics(ctx, 'laser'),
  'compass': paintCompass,
  'ammo_pouch': paintAmmoPouch,
  'field_radio': paintFieldRadio,
  'war_banner': paintWarBanner,
  'command_seal': paintCommandSeal,
  'jade_talisman': paintJadeTalisman,
  'fusion_core': paintFusionCore,
  'cargo:seal': paintCargoSeal,
  'key': paintKey,

  // ── 修真丹药与五行法器（7）──
  'healing-pill': (ctx) => paintPill(ctx, '#34d399', '#065f46'),
  'spirit-pill': (ctx) => paintPill(ctx, '#38bdf8', '#0369a1'),
  'ward-pill': (ctx) => paintPill(ctx, '#fbbf24', '#b45309'),
  'artifact-wood': (ctx) => paintSword(ctx, '#86efac', '#15803d', 'rgba(34,197,94,0.28)'),
  'artifact-stone': (ctx) => paintArmor(ctx, '#a8a29e', '#57534e', '#f59e0b', '#fbbf24'),
  'artifact-water': (ctx) => paintPill(ctx, '#7dd3fc', '#0284c7'),
  'artifact-fire': (ctx) => paintPill(ctx, '#fb923c', '#b91c1c'),
};

const ARMOR_MODULE_COLORS: Readonly<Record<string, string>> = {
  // E7 / E8 主武器（红橙）
  autocannon: '#f97316',
  atcannon: '#f97316',
  antitank: '#f97316',
  twin: '#f97316',
  chainsaw: '#f97316',
  plasma: '#f97316',
  railgun: '#f97316',
  plasmacannon: '#f97316',
  laserarray: '#f97316',
  empcannon: '#f97316',
  plasmaedge: '#f97316',
  // 副武器（琥珀金）
  coax: '#fbbf24',
  grenade: '#fbbf24',
  flak: '#fbbf24',
  dozer: '#fbbf24',
  maghammer: '#fbbf24',
  towershield: '#fbbf24',
  lightshield: '#fbbf24',
  heavyshield: '#fbbf24',
  flamer: '#fbbf24',
  micromissile: '#fbbf24',
  ciws: '#fbbf24',
  slowmissile: '#fbbf24',
  gravityhammer: '#fbbf24',
  // 装甲板（钢蓝）
  composite: '#60a5fa',
  lightframe: '#60a5fa',
  skirts: '#60a5fa',
  tracks: '#60a5fa',
  streamline: '#60a5fa',
  reactive: '#60a5fa',
  structlayer: '#60a5fa',
  phasearmor: '#60a5fa',
  reactorveil: '#60a5fa',
  // 推进背包（翡翠青）
  wingpack: '#2dd4bf',
  booster: '#2dd4bf',
  radarpack: '#2dd4bf',
  jetwing: '#2dd4bf',
  vectorpack: '#2dd4bf',
  antigrav: '#2dd4bf',
  vector: '#2dd4bf',
  sprint: '#2dd4bf',
  // 系统与外挂设备（紫晶）
  radar: '#c084fc',
  shieldgen: '#c084fc',
  jammer: '#c084fc',
  gyro: '#c084fc',
  firecontrol: '#c084fc',
  shieldcore: '#c084fc',
  ecmsuite: '#c084fc',
  overload: '#c084fc',
  swarmprotocol: '#c084fc',
  targeting: '#c084fc',
  aegisdome: '#c084fc',
  pod_missile: '#a855f7',
  smoke: '#a855f7',
  servicerig: '#a855f7',
  miner: '#a855f7',
  repairarm: '#a855f7',
  dronebay: '#a855f7',
  minepod: '#a855f7',
  grapnel: '#a855f7',
  swarmpod: '#a855f7',
  heavybay: '#a855f7',
  lance: '#a855f7',
  phasestep: '#a855f7',
  swarmheavy: '#a855f7',
  shieldproj: '#a855f7',
};

/** 去掉 `item:` 前缀，解析落地物品的内置画笔；未命中返回 null（由调用方回退到占位符小布袋）。 */
export function resolveFloorDropIconPainter(fromType: string): FloorDropIconPainter | null {
  const id = fromType.startsWith('item:') ? fromType.slice(5) : fromType;
  const exact = EXACT_PAINTERS[id];
  if (exact) return exact;
  if (id.startsWith('permit:')) return paintPermitScroll;
  if (id.startsWith('book:')) return paintCultivationBook;
  const modAccent = ARMOR_MODULE_COLORS[id];
  if (modAccent) return (ctx) => paintArmorModule(ctx, modAccent);
  return null;
}

/** 是否有内置落地物品矢量美术 */
export function hasBuiltInFloorDropArt(fromType: string): boolean {
  return resolveFloorDropIconPainter(fromType) !== null;
}

/**
 * 绘制内置落地物品矢量图标。
 * @returns true = 已绘制具体物品美术；false = 无内置美术（应走小布袋占位符）
 */
export function paintBuiltInFloorDropIcon(
  ctx: CanvasRenderingContext2D,
  fromType: string,
  x: number,
  y: number,
  size: number,
): boolean {
  const painter = resolveFloorDropIconPainter(fromType);
  if (!painter) return false;
  ctx.save();
  ctx.translate(x, y);
  const s = Math.max(0.3, size / 20);
  ctx.scale(s, s);
  painter(ctx);
  ctx.restore();
  return true;
}
