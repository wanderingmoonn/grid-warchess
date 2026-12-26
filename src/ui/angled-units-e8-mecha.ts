/**
 * 时代 8 聚变时代（E8）三台主力聚变机甲：「先满甲、再做减法（HWS 套壳理念）」× 6 大槽位高精度微缩渲染器。
 *
 * 与 E7（哑光橄榄绿常规军工）拉开一眼可见的代差：
 * 1. **次世代聚变特战涂装**：冷冽珠光钛白 / 隐身舰灰钢五阶方向渐变 + 曜石碳纤维内构 + 高能聚变青蓝 / 相位紫 / 等离子金点睛，
 *    搭配锐利阵营色战术涂装条，红蓝阵营 1× 实战尺下辨识度拉满；
 * 2. **彻底原创硬核军模**：零高达 V 角、零人形口罩双目、零 Q 版大头、零内扣 X 腿；
 * 3. **HWS 先满甲再减法（全三机巨变差分）**：
 *    - **「塔」Tower (`armor_tower`, 2×2 四足重堡泰坦)**：裸机为精悍四足蜘蛛步战底盘+中央聚变环炉；
 *      穿外甲（支持 1~2 件渐进叠甲！）扣上重型六边防爆主甲、四足护腿盾与相位侧翼重堡；支持双主炮（双轨道炮错位齐射）与反重力全机悬空！
 *    - **「蜂群母体」Swarm (`armor_swarm`, 空中悬浮指挥母机)**：裸机保留 65% 流线蝠鲼战机式指挥涂装（绝不干瘪露骨）；
 *      穿外甲瞬间展开标志性**巨型多面装甲浮游翼罩 + 宽大三片重装推进裙甲**；支持最多 3 件外加装备同屏无遮挡共存！
 *    - **「猎手」Hunter (`armor_hunter`, 4.3 头身高机刃翼截击机)**：挺拔外展 A 字悬浮站姿 + 隐身战机锐角头盔；
 *      穿外甲扣上超音速楔形整流胸罩 + 双层刃翼大肩罩 + 侧腰刀锋稳定裙与锐角护胫；支持主武器（等离子刃/激光阵列）+ 双副武 + 双外挂！
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import { splitFrameModules, type MountedModule, type SplitModules } from './angled-units-armor-modules.ts';

interface E8Pal {
  /** 珠光钛白 / 隐身舰灰五阶装甲渐变 */
  hi: string;
  topLit: string;
  lit: string;
  mid: string;
  shade: string;
  deep: string;
  /** 曜石碳钢内构与高能武器 */
  steelHi: string;
  gunLit: string;
  gunMid: string;
  gunDark: string;
  gunDeep: string;
  /** 聚变能量与高阶涂装点睛 */
  cyan: string;
  cyanCore: string;
  cyanSoft: string;
  goldLit: string;
  goldMid: string;
  goldShade: string;
  phaseLit: string;
  phaseSoft: string;
  flameLit: string;
  flameMid: string;
  dead: string;
  /** 精细军模轮廓与刻线 */
  edge: string;
  seam: string;
  bevelHi: string;
}

function getE8Pal(dim: boolean): E8Pal {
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
    cyanSoft: dim ? 'rgba(110, 160, 175, 0.20)' : 'rgba(59, 240, 255, 0.26)',
    goldLit: dim ? '#bfa972' : '#ffd25a',
    goldMid: dim ? '#998450' : '#d89b28',
    goldShade: dim ? '#695a36' : '#895b14',
    phaseLit: dim ? '#907ea8' : '#b47aff',
    phaseSoft: dim ? 'rgba(144, 126, 168, 0.20)' : 'rgba(180, 122, 255, 0.30)',
    flameLit: dim ? '#c6a278' : '#ffe47c',
    flameMid: dim ? '#9a6548' : '#f26f24',
    dead: '#2f3840',
    edge: dim ? 'rgba(22, 27, 34, 0.62)' : 'rgba(15, 22, 32, 0.80)',
    seam: dim ? 'rgba(22, 27, 34, 0.34)' : 'rgba(15, 22, 32, 0.45)',
    bevelHi: dim ? 'rgba(220, 232, 242, 0.26)' : 'rgba(240, 249, 255, 0.56)',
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

function jointDisc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, p: E8Pal, glow = false): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = p.gunDark;
  ctx.fill();
  ctx.strokeStyle = p.edge;
  ctx.lineWidth = 0.32;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x - r * 0.18, y - r * 0.18, r * 0.5, 0, Math.PI * 2);
  ctx.fillStyle = glow ? p.cyan : p.gunLit;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.22, 0, Math.PI * 2);
  ctx.fillStyle = glow ? p.cyanCore : p.gunDeep;
  ctx.fill();
}

function groundShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  airborne: boolean,
): void {
  const g = ctx.createRadialGradient(cx, cy + (airborne ? 2.4 : 0.6), rx * 0.14, cx, cy + (airborne ? 2.4 : 0.6), rx);
  g.addColorStop(0, airborne ? 'rgba(14, 22, 32, 0.22)' : 'rgba(14, 20, 28, 0.38)');
  g.addColorStop(1, 'rgba(14, 20, 28, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, cy + (airborne ? 2.4 : 0.6), rx, ry, 0.05, 0, Math.PI * 2);
  ctx.fill();
}

function strideOf(opts: AngledUnitPaintOpts): { swing: number; bob: number; recoil: number; phase: number } {
  const phase = opts.march?.front.phase ?? 0;
  const weight = opts.march?.front.weight ?? 0;
  const swing = Math.sin(phase) * weight;
  const bob = opts.march ? Math.abs(Math.cos(phase)) * weight * -0.8 : 0;
  const recoil = opts.pose?.joints?.front.strike ?? 0;
  const idleT = opts.idle ? opts.idle.breath * 6.283 : 0;
  return { swing, bob, recoil, phase: idleT };
}

/* ============================================================================
 * 聚变时代高精度武器 / 副武与护盾 / 推进背包 / 外加装备绘制库
 * ============================================================================ */

/** 主武器（支持 E8 聚变重炮/轨道炮/激光阵列/EMP炮/等离子刃 + 兼容 E7 常规武器） */
function drawE8MainWeapon(
  ctx: CanvasRenderingContext2D,
  mod: MountedModule,
  p: E8Pal,
  pal: TeamClothPalette,
  scale = 1,
  angle = 0.36,
): void {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.rotate(angle);
  const live = !mod.offline;

  switch (mod.id) {
    case 'railgun': {
      // 超长双轨电磁轨道炮（聚变时代最高辨识度重炮：后置储能电容舱 + 双平行超导加速导轨 + 青蓝电磁弧芯！）
      plateGrad(ctx, [[-8.6, -2.5], [2.8, -2.4], [2.6, 1.9], [-9.0, 2.0]], p.topLit, p.shade, p.edge, 0.38);
      poly(ctx, [[-6.8, -2.0], [-1.8, -2.0], [-2.0, -0.6], [-7.0, -0.6]], pal.lit);
      // 聚变蓄能圆柱电容匣
      plateGrad(ctx, [[-6.0, 1.6], [1.4, 1.6], [1.2, 3.3], [-6.2, 3.3]], p.gunLit, p.gunDark, p.edge, 0.32);
      if (live) seg(ctx, -5.0, 2.4, 0.4, 2.4, p.cyan, 0.5);
      // 上下双平行电磁加速导轨（超长霸气身管，中间留出发光加速缝！）
      plateGrad(ctx, [[2.4, -2.2], [19.4, -1.7], [18.8, -0.6], [2.4, -0.8]], p.hi, p.mid, p.edge, 0.34);
      plateGrad(ctx, [[2.4, 0.6], [18.8, 0.4], [19.4, 1.5], [2.4, 1.8]], p.lit, p.deep, p.edge, 0.34);
      // 磁轨卡箍 + 中心高能青蓝加速电弧槽
      if (live) {
        seg(ctx, 2.6, -0.1, 18.6, -0.1, p.cyan, 0.85);
        seg(ctx, 3.2, -0.1, 18.2, -0.1, p.cyanCore, 0.32);
      }
      for (const cx of [6.2, 10.6, 15.0]) {
        poly(ctx, [[cx, -2.1], [cx + 1.1, -2.1], [cx + 1.1, 1.6], [cx, 1.6]], p.gunDark, p.edge, 0.28);
      }
      seg(ctx, 2.8, -1.9, 18.8, -1.4, p.bevelHi, 0.32);
      break;
    }

    case 'plasmacannon': {
      // 重型等离子加农炮（厚重热磁约束炮匣 + 发光橙金等离子束缚环）
      plateGrad(ctx, [[-6.4, -2.4], [3.6, -2.2], [3.4, 1.8], [-6.8, 1.9]], p.topLit, p.shade, p.edge, 0.38);
      poly(ctx, [[-4.8, -1.8], [0.8, -1.8], [0.6, -0.4], [-5.0, -0.4]], pal.lit);
      plateGrad(ctx, [[3.2, -1.7], [14.4, -1.5], [14.0, 1.4], [3.2, 1.5]], p.gunLit, p.gunDark, p.edge, 0.36);
      for (const rx of [5.4, 8.2, 11.0]) {
        poly(ctx, [[rx, -1.9], [rx + 1.1, -1.9], [rx + 1.1, 1.7], [rx, 1.7]], p.mid, p.edge, 0.28);
      }
      if (live) {
        seg(ctx, 4.0, -0.1, 13.8, -0.1, p.goldLit, 0.9);
        ctx.fillStyle = p.goldLit;
        ctx.beginPath();
        ctx.arc(14.5, -0.1, 1.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff9d8';
        ctx.beginPath();
        ctx.arc(14.5, -0.1, 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'laserarray': {
      // 三联聚焦激光阵列步枪（流线钛白护壳 + 三棱聚焦镜筒 + 亮青聚焦棱镜）
      plateGrad(ctx, [[-5.6, -2.0], [4.0, -1.9], [3.8, 1.5], [-6.0, 1.6]], p.hi, p.shade, p.edge, 0.36);
      poly(ctx, [[-3.8, -1.5], [1.4, -1.4], [1.2, -0.3], [-4.0, -0.4]], pal.lit);
      for (const dy of [-0.95, 0, 0.95]) {
        seg(ctx, 3.8, dy, 14.2, dy, p.gunDark, 0.72);
        if (live) seg(ctx, 4.4, dy, 13.8, dy, p.cyan, 0.28);
      }
      poly(ctx, [[12.0, -1.5], [14.8, -1.5], [14.8, 1.5], [12.0, 1.5]], p.topLit, p.edge, 0.32);
      if (live) seg(ctx, 14.6, -1.0, 14.6, 1.0, p.cyanCore, 0.55);
      break;
    }

    case 'empcannon': {
      // 电磁脉冲炮（宽口谐振线圈 + 相位紫电弧发生环）
      plateGrad(ctx, [[-5.2, -2.0], [3.6, -1.9], [3.4, 1.5], [-5.4, 1.6]], p.topLit, p.shade, p.edge, 0.36);
      poly(ctx, [[3.4, -1.4], [12.6, -2.0], [12.6, 1.9], [3.4, 1.4]], p.gunMid, p.edge, 0.34);
      for (const rx of [5.4, 8.2, 10.8]) {
        seg(ctx, rx, -1.8, rx, 1.8, live ? p.phaseLit : p.gunLit, 0.7);
      }
      if (live) {
        seg(ctx, 4.0, 0, 12.6, 0, p.phaseLit, 0.72);
        seg(ctx, 12.4, -1.2, 13.8, 0, p.cyanCore, 0.45);
        seg(ctx, 12.4, 1.2, 13.8, 0, p.cyanCore, 0.45);
      }
      break;
    }

    case 'plasmaedge': {
      // 高出力前臂等离子高频战刃（极锐利高速近战王牌武器：流线剑柄护手 + 灼热发光青白能量弧刃！）
      plateGrad(ctx, [[-4.4, -1.6], [2.6, -1.5], [2.4, 1.4], [-4.6, 1.4]], p.hi, p.shade, p.edge, 0.36);
      poly(ctx, [[-2.4, -1.1], [1.4, -1.1], [1.2, 0.0], [-2.6, 0.0]], pal.lit);
      // 能量束缚脊骨
      plateGrad(ctx, [[2.2, -1.2], [11.6, -0.8], [10.4, 0.4], [2.0, 0.4]], p.gunLit, p.gunDark, p.edge, 0.3);
      if (live) {
        // 外层青蓝等离子光焰刃体
        poly(ctx, [[2.4, -0.6], [17.4, -0.2], [13.6, 2.6], [1.8, 1.4]], p.cyanSoft);
        poly(ctx, [[2.6, -0.4], [16.2, -0.1], [12.8, 1.9], [2.2, 1.0]], p.cyan);
        poly(ctx, [[3.0, -0.2], [14.6, 0.0], [11.8, 1.0], [2.8, 0.6]], p.cyanCore);
      } else {
        poly(ctx, [[2.4, -0.4], [13.6, 0.0], [11.4, 1.4], [2.0, 0.8]], p.gunMid, p.edge, 0.28);
      }
      break;
    }

    default: {
      // 兼容 E7 常规武器（加特林/滑膛炮/双联炮等）以聚变钛灰涂装呈现
      plateGrad(ctx, [[-5.0, -1.8], [3.8, -1.7], [3.6, 1.3], [-5.2, 1.4]], p.topLit, p.shade, p.edge, 0.36);
      poly(ctx, [[-2.6, -1.3], [1.4, -1.3], [1.2, -0.3], [-2.8, -0.3]], pal.lit);
      seg(ctx, 3.6, -0.3, 13.6, -0.3, p.gunDark, 1.5);
      seg(ctx, 3.8, -0.65, 13.2, -0.65, p.steelHi, 0.36);
      if (live) seg(ctx, 4.2, 0.2, 12.6, 0.2, p.cyan, 0.36);
      break;
    }
  }
  ctx.restore();
}

/** 副武器 / 能量护盾（支持 E8 微型导弹巢/近防激光/缓速弹/重力锤 + E7 轻盾/塔盾） */
function drawE8SubModule(
  ctx: CanvasRenderingContext2D,
  mod: MountedModule,
  p: E8Pal,
  pal: TeamClothPalette,
  scale = 1,
): void {
  ctx.save();
  ctx.scale(scale, scale);
  const live = !mod.offline;

  switch (mod.id) {
    case 'towershield': {
      // 聚变级六边形复合相位塔盾
      poly(ctx, [[-2.4, -8.4], [3.0, -6.4], [5.0, 4.4], [2.8, 10.2], [-1.2, 8.2], [-3.4, -3.8]], p.deep, p.edge, 0.42);
      plateGrad(ctx, [[-1.5, -7.8], [2.6, -6.0], [4.4, 4.0], [2.3, 9.4], [-0.5, 7.6], [-2.4, -3.4]], p.hi, p.shade, p.edge, 0.36);
      poly(ctx, [[-1.4, -1.4], [3.4, 0.8], [3.6, 2.8], [-1.2, 0.6]], pal.lit);
      if (live) {
        seg(ctx, 2.5, -5.6, 4.2, 3.8, p.cyan, 0.6);
        seg(ctx, -1.2, -6.6, 2.2, -5.0, p.bevelHi, 0.38);
      }
      break;
    }

    case 'lightshield': {
      // 流线高速光学刃盾
      poly(ctx, [[-1.6, -5.8], [2.4, -3.8], [3.8, 4.0], [1.4, 7.2], [-1.8, 4.2], [-2.4, -2.4]], p.deep, p.edge, 0.38);
      plateGrad(ctx, [[-0.9, -5.2], [2.0, -3.4], [3.2, 3.6], [1.1, 6.4], [-1.2, 3.8], [-1.6, -2.0]], p.hi, p.shade, p.edge, 0.32);
      poly(ctx, [[-1.1, -0.8], [2.6, 0.8], [2.8, 2.2], [-0.9, 0.6]], pal.lit);
      if (live) seg(ctx, 2.1, -3.0, 3.1, 3.4, p.cyan, 0.56);
      break;
    }

    case 'micromissile': {
      // 多联装蜂窝微型导弹发射箱（9 发高密度红橙弹头阵列）
      plateGrad(ctx, [[-2.8, -3.2], [3.2, -2.2], [3.6, 2.8], [-2.4, 2.0]], p.topLit, p.shade, p.edge, 0.36);
      poly(ctx, [[-1.8, -2.3], [2.6, -1.5], [2.9, 2.1], [-1.5, 1.4]], p.gunDeep);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          ctx.fillStyle = live ? '#ef5644' : p.gunMid;
          ctx.beginPath();
          ctx.arc(-0.8 + c * 1.45, -1.3 + r * 1.25 + c * 0.22, 0.42, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case 'ciws': {
      // 高速近防激光双管转塔（流线雷达罩 + 青蓝激光发射管）
      plateGrad(ctx, [[-2.4, -2.0], [2.8, -1.4], [3.2, 1.8], [-2.0, 1.6]], p.hi, p.shade, p.edge, 0.34);
      seg(ctx, 2.4, -0.6, 8.6, 1.4, p.gunDark, 0.9);
      seg(ctx, 2.2, 0.6, 8.2, 2.5, p.gunDark, 0.9);
      if (live) {
        seg(ctx, 2.8, -0.6, 8.4, 1.3, p.cyan, 0.34);
        seg(ctx, 2.6, 0.6, 8.0, 2.4, p.cyan, 0.34);
      }
      break;
    }

    case 'slowmissile': {
      // 缓速弹发射器（相位紫低温抑制弹巢）
      plateGrad(ctx, [[-2.6, -2.4], [3.4, -1.2], [3.2, 2.6], [-2.4, 1.6]], p.topLit, p.shade, p.edge, 0.36);
      poly(ctx, [[-1.6, -1.4], [2.6, -0.6], [2.5, 1.6], [-1.5, 0.9]], p.gunDeep);
      for (const [mx, my] of [[-0.5, -0.3], [1.2, 0.1], [-0.4, 0.8], [1.3, 1.1]] as const) {
        ctx.fillStyle = live ? p.phaseLit : p.gunMid;
        ctx.beginPath();
        ctx.arc(mx, my, 0.52, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'gravityhammer': {
      // 重力场破城战锤（紫青引力线圈重锤头，向外斜探不遮躯干）
      seg(ctx, -1.4, -0.8, 5.2, 4.4, p.gunMid, 1.5);
      plateGrad(ctx, [[3.4, 1.4], [8.6, 4.2], [6.6, 8.2], [1.6, 5.4]], p.topLit, p.deep, p.edge, 0.38);
      if (live) {
        seg(ctx, 6.2, 4.4, 4.8, 7.2, p.phaseLit, 0.85);
        seg(ctx, 4.8, 3.6, 3.4, 6.4, p.cyan, 0.5);
      }
      break;
    }

    default: {
      plateGrad(ctx, [[-2.2, -1.4], [3.4, 0.2], [2.8, 2.2], [-2.4, 0.8]], p.gunLit, p.gunDark, p.edge, 0.34);
      seg(ctx, 2.6, 1.0, 7.6, 2.6, p.gunDark, 1.15);
      break;
    }
  }
  ctx.restore();
}

/** 聚变推进背包（反重力浮空环 / 矢量喷口 / 战术冲刺双三角翼 / 雷达尾梁） */
function drawE8PackLayer(
  ctx: CanvasRenderingContext2D,
  packs: readonly MountedModule[],
  p: E8Pal,
  pal: TeamClothPalette,
  anchorX: number,
  anchorY: number,
  frameId: 'tower' | 'swarm' | 'hunter',
): void {
  const pack = packs[0];
  ctx.save();
  ctx.translate(anchorX, anchorY);

  if (!pack) {
    // 裸机紧凑聚变能源背匣
    const sc = frameId === 'tower' ? 1.35 : 1;
    ctx.scale(sc, sc);
    plateGrad(ctx, [[-4.0, -3.2], [1.8, -3.4], [2.0, 2.2], [-3.6, 2.0]], p.mid, p.deep, p.edge, 0.34);
    ctx.restore();
    return;
  }

  const live = !pack.offline;

  if (frameId === 'tower') {
    if (pack.id === 'antigrav') {
      // 「塔」反重力悬浮模式：车尾与舰体后舷展开双组巨型悬浮稳定推进翼舱（底盘履带同步收束转为四联反重力涡轮！）
      plateGrad(ctx, [[-21.2, -16.8], [-11.0, -21.2], [-10.0, -13.4], [-22.6, -11.4]], p.hi, p.shade, p.edge, 0.42);
      poly(ctx, [[-19.2, -15.6], [-12.2, -18.6], [-11.8, -16.6], [-18.8, -13.6]], pal.lit);
      plateGrad(ctx, [[10.6, -21.4], [20.4, -17.0], [21.6, -11.8], [9.8, -13.8]], p.topLit, p.deep, p.edge, 0.42);
      if (live) {
        seg(ctx, -20.8, -11.8, -11.2, -13.4, p.cyan, 0.72);
        seg(ctx, 11.0, -13.8, 20.2, -12.0, p.cyan, 0.72);
        poly(ctx, [[-20.8, -11.4], [-14.2, -12.2], [-18.4, -5.6]], p.cyanSoft);
        poly(ctx, [[13.8, -12.4], [20.0, -11.6], [17.8, -5.8]], p.cyanSoft);
      }
    } else {
      // 「塔」陆行战列舰重型舰尾双聚变矢量引擎舱 + 高耸舰尾散热鳍塔
      plateGrad(ctx, [[-19.8, -18.2], [-10.4, -22.2], [-9.4, -10.8], [-18.6, -9.8]], p.hi, p.shade, p.edge, 0.42);
      poly(ctx, [[-18.2, -16.4], [-12.0, -19.2], [-11.6, -16.6], [-17.8, -14.0]], p.gunDeep);
      if (live) {
        seg(ctx, -17.4, -15.2, -12.6, -17.4, p.cyan, 0.68);
        poly(ctx, [[-19.2, -10.0], [-14.4, -10.2], [-22.4, -6.2]], p.cyanSoft);
        poly(ctx, [[-18.6, -10.2], [-15.6, -10.4], [-20.8, -7.6]], p.cyan);
      }
    }
    ctx.restore();
    return;
  }

  if (frameId === 'swarm') {
    // 「蜂群母体」高耸双聚变推进舱 + 长距电子战尾梁稳定翼
    plateGrad(ctx, [[-11.8, -11.6], [-4.4, -12.8], [-3.4, -2.4], [-10.4, -1.8]], p.hi, p.shade, p.edge, 0.4);
    plateGrad(ctx, [[3.8, -12.2], [10.8, -10.8], [9.8, -1.8], [3.2, -2.4]], p.lit, p.deep, p.edge, 0.4);
    // 顶部后掠指挥通信尾梁（水平后掠稳定器，绝非头顶 V 角）
    plateGrad(ctx, [[-16.4, -8.2], [-7.2, -10.4], [-6.6, -6.2], [-15.2, -4.6]], p.hi, p.mid, p.edge, 0.36);
    poly(ctx, [[-13.6, -7.8], [-9.2, -8.8], [-8.8, -7.2], [-13.2, -6.2]], pal.lit);
    if (live) {
      seg(ctx, -10.4, -9.8, -5.6, -10.6, p.cyan, 0.6);
      seg(ctx, 5.0, -10.0, 9.4, -9.2, p.cyan, 0.6);
      poly(ctx, [[-10.2, -1.8], [-6.2, -1.8], [-9.2, 4.2]], p.cyanSoft);
      poly(ctx, [[-9.4, -1.8], [-7.0, -1.8], [-8.8, 2.6]], p.cyan);
      poly(ctx, [[5.4, -1.8], [9.2, -1.8], [8.2, 3.8]], p.cyanSoft);
    }
    ctx.restore();
    return;
  }

  // 「猎手」高速：可变几何大展弦比双掠等离子三角飞翼（纯正现代超音速隐身翼，零头顶兔耳/V 角！）
  // 远侧右翼
  plateGrad(ctx, [[3.2, -3.4], [17.4, -7.6], [15.8, -2.8], [3.6, -0.2]], p.lit, p.deep, p.edge, 0.36);
  plateGrad(ctx, [[13.8, -6.6], [19.4, -9.0], [18.0, -4.8], [13.2, -3.4]], p.topLit, p.shade, p.edge, 0.32);
  poly(ctx, [[7.6, -4.4], [12.4, -5.8], [11.8, -4.2], [7.2, -2.9]], pal.lit);
  if (live) seg(ctx, 5.2, -1.4, 15.6, -4.4, p.cyan, 0.5);

  // 中央流线双涵道聚变加力舱
  plateGrad(ctx, [[-5.2, -4.4], [3.4, -4.6], [3.2, 2.4], [-4.8, 2.2]], p.topLit, p.shade, p.edge, 0.38);

  // 近侧左大掠刃翼 + 外置翼尖等离子加速鳍
  plateGrad(ctx, [[-4.4, -3.0], [-20.2, -7.8], [-18.2, -2.0], [-3.8, 0.8]], p.hi, p.mid, p.edge, 0.4);
  plateGrad(ctx, [[-16.0, -6.6], [-21.6, -9.8], [-19.8, -4.8], [-15.2, -3.0]], p.hi, p.shade, p.edge, 0.36);
  seg(ctx, -4.8, -2.6, -19.2, -7.2, p.bevelHi, 0.4);
  poly(ctx, [[-8.6, -3.6], [-14.8, -5.4], [-13.8, -3.4], [-8.0, -1.8]], pal.lit);
  if (live) {
    seg(ctx, -6.0, -0.4, -17.4, -3.4, p.cyan, 0.56);
    // 高能蓝白等离子加力尾焰
    poly(ctx, [[-4.8, 2.2], [-1.8, 2.2], [-4.4, 7.6]], p.cyanSoft);
    poly(ctx, [[-4.0, 2.2], [-2.5, 2.2], [-3.8, 5.6]], p.cyan);
    poly(ctx, [[0.0, 2.2], [2.6, 2.2], [1.0, 7.0]], p.cyanSoft);
    poly(ctx, [[0.6, 2.2], [2.0, 2.2], [1.2, 5.2]], p.cyan);
  }
  ctx.restore();
}

/** 聚变外加装备（重装蜂群编队无人机 / 轨道打击激光引导阵 / 相位穿越折跃残影 / 护盾投影仪 / 导弹巢） */
function drawE8DevicesLayer(
  ctx: CanvasRenderingContext2D,
  devices: readonly MountedModule[],
  p: E8Pal,
  pal: TeamClothPalette,
  lancePt: Pt,
  podPt: Pt,
  dronePts: ReadonlyArray<Pt>,
  idlePhase: number,
): void {
  let droneDrawn = false;
  let podUsed = false;

  for (let i = 0; i < devices.length; i++) {
    const dev = devices[i]!;
    const live = !dev.offline;

    if (dev.id === 'heavybay' || dev.id === 'swarmheavy' || dev.id === 'dronebay' || dev.id === 'swarmpod') {
      if (droneDrawn) continue;
      droneDrawn = true;
      // 聚变重装三角翼浮游无人机编队（棱角锐利、青蓝推进眼，与母机同色系无缝成套！）
      const count = dev.id === 'heavybay' || dev.id === 'swarmheavy' ? dronePts.length : Math.min(2, dronePts.length);
      for (let k = 0; k < count; k++) {
        const [dx, dy] = dronePts[k]!;
        const bob = Math.sin(idlePhase + k * 1.6) * 0.85;
        ctx.save();
        ctx.translate(dx, dy + bob);
        // 锐利后掠三角翼无人机壳
        plateGrad(ctx, [[-3.4, -0.4], [0.2, -2.0], [3.6, 0.2], [1.2, 1.5], [-2.2, 1.2]], p.hi, p.shade, p.edge, 0.34);
        poly(ctx, [[-1.6, -0.6], [1.2, -1.0], [1.6, 0.0], [-1.2, 0.3]], pal.lit);
        if (live) {
          ctx.fillStyle = p.cyan;
          ctx.beginPath();
          ctx.arc(2.1, 0.2, 0.56, 0, Math.PI * 2);
          ctx.fill();
          seg(ctx, -3.2, 0.2, -5.0, 0.6, p.cyanSoft, 0.9);
        }
        ctx.restore();
      }
    } else if (dev.id === 'lance') {
      // 轨道打击激光引导天线阵（背顶高置精锐指向雷达 + 垂直向天轨道通讯光束）
      const [lx, ly] = lancePt;
      ctx.save();
      ctx.translate(lx, ly);
      seg(ctx, 0, 3.2, 0, 0, p.gunLit, 1.4);
      plateGrad(ctx, [[-3.8, -1.6], [3.8, -2.8], [4.4, 0.6], [-3.2, 1.6]], p.hi, p.shade, p.edge, 0.36);
      poly(ctx, [[-2.6, -1.0], [2.8, -1.9], [3.2, 0.0], [-2.2, 0.8]], p.gunDeep);
      if (live) {
        ctx.fillStyle = p.goldLit;
        ctx.beginPath();
        ctx.arc(0.4, -1.2, 0.72, 0, Math.PI * 2);
        ctx.fill();
        // 细锐向上轨道激光标定光束
        seg(ctx, 0.4, -1.8, 0.4, -10.5, 'rgba(255, 210, 90, 0.42)', 1.2);
        seg(ctx, 0.4, -1.8, 0.4, -10.5, p.goldLit, 0.38);
      }
      ctx.restore();
    } else if (dev.id === 'phasestep') {
      // 相位穿越发生器：机体斜后方两道凌厉的紫青空间折跃残影折线（极具高速跃迁科幻感！）
      if (live) {
        ctx.save();
        for (const [ox, alpha, w] of [[-12.6, 0.72, 1.1], [-16.4, 0.42, 0.85]] as const) {
          ctx.strokeStyle = p.phaseLit;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = w;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(ox + 2.6, -18.8);
          ctx.lineTo(ox - 1.4, -13.2);
          ctx.lineTo(ox + 2.2, -7.2);
          ctx.stroke();
        }
        ctx.restore();
      }
    } else if (dev.id === 'shieldproj') {
      // 护盾投影仪：高置六边形全息力场发生器 + 柔和青蓝投射棱镜
      const [px, py] = podUsed ? [lancePt[0] - 5.2, lancePt[1] + 1.4] : podPt;
      podUsed = true;
      ctx.save();
      ctx.translate(px, py);
      plateGrad(ctx, [[-2.6, -2.6], [2.6, -2.6], [3.4, 0.4], [0, 2.4], [-3.4, 0.4]], p.hi, p.shade, p.edge, 0.36);
      if (live) {
        poly(ctx, [[-1.6, -1.4], [1.6, -1.4], [2.0, 0.2], [0, 1.4], [-2.0, 0.2]], p.cyan);
        ctx.strokeStyle = 'rgba(130, 246, 255, 0.52)';
        ctx.lineWidth = 0.45;
        ctx.beginPath();
        ctx.arc(0, 0, 4.4, -Math.PI * 0.65, Math.PI * 0.25);
        ctx.stroke();
      }
      ctx.restore();
    } else if (dev.id === 'pod_missile') {
      const [px, py] = podPt;
      podUsed = true;
      ctx.save();
      ctx.translate(px, py);
      plateGrad(ctx, [[-3.4, -3.2], [1.8, -4.2], [3.8, -2.8], [3.8, 1.4], [-1.4, 2.4], [-3.4, 1.0]], p.hi, p.shade, p.edge, 0.38);
      poly(ctx, [[-1.2, -1.8], [3.4, -2.6], [3.4, 1.0], [-1.2, 1.8]], p.gunDeep);
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          ctx.fillStyle = live ? '#ef5644' : p.gunMid;
          ctx.beginPath();
          ctx.arc(-0.3 + c * 1.4, -0.7 + r * 1.4 - c * 0.28, 0.46, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }
}

/** 内置聚变系统柔和能量表现（无俗气虚线圈！改为高质感反导前弧护盾 / 集群战术数据流 / 超载金核光晕） */
function drawE8SystemLayer(
  ctx: CanvasRenderingContext2D,
  systems: readonly MountedModule[],
  p: E8Pal,
  cx: number,
  cy: number,
  r: number,
): void {
  for (const sys of systems) {
    if (sys.offline) continue;
    if (sys.id === 'aegisdome' || sys.id === 'shieldgen') {
      ctx.save();
      const grad = ctx.createRadialGradient(cx + r * 0.3, cy, r * 0.6, cx + r * 0.1, cy, r * 1.12);
      grad.addColorStop(0, 'rgba(59, 240, 255, 0)');
      grad.addColorStop(0.84, 'rgba(59, 240, 255, 0.16)');
      grad.addColorStop(1, 'rgba(59, 240, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx + r * 0.1, cy, r * 1.12, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.fill();
      ctx.strokeStyle = 'rgba(130, 248, 255, 0.48)';
      ctx.lineWidth = 0.56;
      ctx.beginPath();
      ctx.arc(cx + r * 0.08, cy, r * 0.96, -Math.PI * 0.36, Math.PI * 0.36);
      ctx.stroke();
      ctx.restore();
    } else if (sys.id === 'overload') {
      ctx.save();
      const g = ctx.createRadialGradient(cx, cy - 2, 1.5, cx, cy - 2, r * 0.52);
      g.addColorStop(0, 'rgba(255, 210, 90, 0.32)');
      g.addColorStop(1, 'rgba(255, 210, 90, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy - 2, r * 0.52, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (sys.id === 'swarmprotocol') {
      ctx.save();
      ctx.strokeStyle = p.cyan;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 0.45;
      ctx.beginPath();
      ctx.arc(cx, cy - r * 0.62, r * 0.36, -Math.PI * 0.82, -Math.PI * 0.18);
      ctx.stroke();
      ctx.restore();
    } else if (sys.id === 'targeting' || sys.id === 'radar') {
      ctx.save();
      ctx.strokeStyle = p.cyan;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 0.4;
      ctx.beginPath();
      ctx.moveTo(cx + 4.0, cy - r * 0.55);
      ctx.lineTo(cx + r * 0.95, cy - r * 0.42);
      ctx.stroke();
      ctx.restore();
    }
  }
}

/* ============================================================================
 * 一、「塔」Tower（armor_tower · 2×2 占地 · 超重履带陆行战列舰 / 反重力悬浮堡垒）
 *
 * 彻底告别蜘蛛腿！重塑为名副其实的 2×2 **超重四履带陆行战列舰 + 高耸棱堡主炮塔**：
 * - ① 裸机：四组并联超宽履带总成（前二后二，经典猛犸/陆行战列舰气场）+ 斜角装甲舰体 + 高耸三层战列舰棱堡炮塔与聚变炉芯；
 * - ② +外甲（1~2 档 HWS 重堡套壳！）：
 *   · 1 档：全周加厚斜角防爆侧裙甲包裹履带 + 巨型破障舰首斜甲 + 炮塔双侧厚重复合颊甲；
 *   · 2 档（双甲/相位甲）：舰体与炮塔外扩双层相位重堡护翼 + 发光青蓝相位棱边 + 舰桥顶防爆装甲眉檐！
 * - ③ +推进背包（`antigrav` 变身悬浮堡垒！）：
 *   · 装 `antigrav` 时，四组履带底盘切换为**四联大型发光反重力等离子浮空涡轮舱** + 舰尾双悬浮稳定翼，整座陆行战列舰升空悬停！
 *   · 装 `vector`/`booster` 时，舰尾加装巨型双聚变矢量推进引擎舱；
 * - ④ 满配（9 槽终极陆行战列舰）：高耸主炮塔左右错位齐射**双超长重炮（电磁轨道炮 + 等离子加农/双轨道炮）** + 舰首/舷侧复合重盾与近防副炮 + 舰桥顶置轨道打击激光引导阵！
 * ============================================================================ */
function paintE8Tower(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const p = getE8Pal(opts.dim);
  const mods: SplitModules = splitFrameModules(opts);
  const { swing, bob, recoil, phase } = strideOf(opts);
  const plateCount = mods.plate.length;
  const hasPhase = mods.plate.some((m) => m.id === 'phasearmor');
  const hasAntiGrav = mods.pack.some((m) => m.id === 'antigrav' && !m.offline);
  const airborne = opts.airborne || hasAntiGrav;
  const floatY = airborne ? -4.2 + Math.sin(phase) * 0.9 : bob * 0.45;
  const treadShift = airborne ? 0 : Math.sin(swing * 3.1) * 0.8;

  ctx.save();
  ctx.scale(opts.facing, 1);

  // 2×2 超重陆行战列舰接地投影 + 反重力悬浮等离子光环
  groundShadow(ctx, 0.4, 3.6, plateCount > 0 ? 25.4 : 23.2, 9.6, airborne);
  if (airborne) {
    const hoverG = ctx.createRadialGradient(0, 3.8, 3.0, 0, 3.8, 21.0);
    hoverG.addColorStop(0, 'rgba(59, 240, 255, 0.34)');
    hoverG.addColorStop(0.7, 'rgba(59, 240, 255, 0.14)');
    hoverG.addColorStop(1, 'rgba(59, 240, 255, 0)');
    ctx.fillStyle = hoverG;
    ctx.beginPath();
    ctx.ellipse(0.4, 3.8, 21.0, 7.6, 0.04, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = p.cyan;
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.ellipse(0.4, 3.8, 16.4, 5.8, 0.04, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(0, floatY);

  /** 绘制一组超重履带舱（地面态 = 重装履带+负重轮+钢甲挡泥罩；反重力态 = 收束变身为发光反重力浮空涡轮舱！） */
  const drawDrivePod = (cx: number, cy: number, front: boolean): void => {
    ctx.save();
    ctx.translate(cx, cy);
    const cHi = front ? p.hi : p.lit;
    const cMid = front ? p.topLit : p.mid;
    const cDark = front ? p.shade : p.deep;

    if (airborne) {
      // 【反重力悬浮堡垒形态】收起履带，展开六角磁悬浮反重力涡轮舱 + 底部强光浮空等离子盘！
      plateGrad(ctx, [[-8.6, -2.6], [8.6, -2.6], [10.4, 1.8], [-10.4, 1.8]], cHi, cDark, p.edge, 0.42);
      poly(ctx, [[-6.8, -1.8], [6.8, -1.8], [7.2, -0.4], [-7.2, -0.4]], front ? pal.lit : pal.mid);
      // 底部发光反重力环与向下喷流
      poly(ctx, [[-8.8, 1.8], [8.8, 1.8], [7.2, 3.8], [-7.2, 3.8]], p.gunDark, p.edge, 0.36);
      seg(ctx, -7.2, 2.8, 7.2, 2.8, p.cyan, 0.9);
      seg(ctx, -5.6, 2.8, 5.6, 2.8, p.cyanCore, 0.36);
      ctx.fillStyle = p.cyanSoft;
      ctx.beginPath();
      ctx.ellipse(0, 4.4, 7.8, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 【超重履带陆行战列舰形态】宽大厚实全地形装甲履带总成 + 4 组负重轮 + 钢甲履带护罩！
      // 履带暗钢外圈
      poly(ctx, [[-9.6, -1.6], [9.6, -1.6], [11.2, 1.4], [9.2, 4.4], [-9.2, 4.4], [-11.2, 1.4]], p.gunDark, p.edge, 0.44);
      // 履带内侧负重轮暗槽与四组实心钢轮
      poly(ctx, [[-8.4, 0.2], [8.4, 0.2], [7.8, 3.3], [-7.8, 3.3]], p.gunDeep);
      for (const wx of [-5.8, -1.9, 1.9, 5.8]) {
        ctx.beginPath();
        ctx.arc(wx + treadShift * 0.4, 1.8, 1.35, 0, Math.PI * 2);
        ctx.fillStyle = p.gunLit;
        ctx.fill();
        ctx.strokeStyle = p.edge;
        ctx.lineWidth = 0.28;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(wx + treadShift * 0.4, 1.8, 0.48, 0, Math.PI * 2);
        ctx.fillStyle = p.gunDeep;
        ctx.fill();
      }
      // 履带上部斜角装甲挡泥盖板
      plateGrad(ctx, [[-9.8, -3.4], [9.8, -3.4], [11.2, -0.4], [-11.2, -0.4]], cHi, cDark, p.edge, 0.4);
      if (front) seg(ctx, -9.0, -3.0, 9.0, -3.0, p.bevelHi, 0.36);
    }

    if (plateCount >= 1) {
      // 【HWS 外甲套壳】超厚斜切防爆履带侧裙甲完全包覆履带舱！
      plateGrad(ctx, [[-11.2, -4.0], [11.2, -4.0], [12.4, 1.6], [-12.0, 1.6]], cHi, cDark, p.edge, 0.44);
      plateGrad(ctx, [[-10.4, -3.4], [10.4, -3.4], [11.0, -0.6], [-10.6, -0.6]], cHi, cMid, p.seam, 0.26);
      poly(ctx, [[-8.8, -1.6], [8.8, -1.6], [9.2, 0.0], [-8.8, 0.0]], front ? pal.lit : pal.mid);
      // 侧裙防爆分块刻线
      for (const sx of [-4.2, 4.2]) seg(ctx, sx, -3.8, sx + 0.4, 1.4, p.seam, 0.32);
      if (hasPhase || plateCount >= 2) {
        seg(ctx, -10.8, 1.2, 11.2, 1.2, p.cyan, 0.56);
      }
    }
    ctx.restore();
  };

  // ── 1. 远侧后舷履带舱（3/4 斜俯视靠后上方） + 舰尾推进背包 ──
  drawDrivePod(-12.2, -8.8, false);
  drawDrivePod(10.6, -6.2, false);
  drawE8PackLayer(ctx, mods.pack, p, pal, -1.2, -6.6, 'tower');

  // ── 2. 宽大 3/4 斜角主舰体底盘（Land Battleship Lower Hull · 与菱形战棋格精准契合！） ──
  plateGrad(
    ctx,
    [[-20.0, -12.6], [-13.4, -16.4], [14.8, -14.8], [21.6, -9.2], [20.4, -0.8], [13.8, 3.2], [-15.8, 0.2], [-20.8, -4.6]],
    p.hi,
    p.shade,
    p.edge,
    0.46,
  );
  // 受光甲板上平面（微倾 3/4 透视）
  plateGrad(ctx, [[-19.0, -12.4], [-13.0, -16.0], [14.4, -14.4], [19.8, -9.6], [-12.0, -11.4]], p.hi, p.topLit, p.seam, 0.28);
  // 舰首正面斜甲 + 双聚变散热进气口 + 阵营舰首识别带
  plateGrad(ctx, [[12.4, -10.0], [21.6, -9.2], [20.4, -0.8], [12.0, 0.6]], p.mid, p.deep, p.seam, 0.28);
  poly(ctx, [[-17.2, -8.2], [18.2, -6.0], [17.6, -4.0], [-16.6, -6.2]], pal.lit);
  // 舰首发光青蓝聚变冷却格栅
  poly(ctx, [[13.8, -8.4], [18.8, -7.8], [18.4, -6.2], [13.4, -6.8]], p.gunDeep);
  seg(ctx, 14.2, -7.5, 18.2, -7.1, p.cyan, 0.65);

  if (plateCount >= 1) {
    // 【HWS 外甲套壳 · 1 档】一体锻造式斜角破障舰首重楔甲 + 破障防撞铲齿！
    plateGrad(
      ctx,
      [[12.8, -10.8], [22.8, -8.8], [24.6, -0.6], [14.4, 3.4], [12.0, -1.6]],
      p.hi,
      p.shade,
      p.edge,
      0.46,
    );
    poly(ctx, [[14.4, -7.4], [22.4, -5.8], [22.2, -4.0], [14.2, -5.6]], pal.lit);
    seg(ctx, 13.4, -10.2, 22.2, -8.4, p.bevelHi, 0.44);
    // 舰首下方斜角破障铲齿
    poly(ctx, [[15.2, 1.8], [24.4, -0.2], [25.6, 2.6], [15.4, 4.4]], p.gunDark, p.edge, 0.4);
    if (hasPhase || plateCount >= 2) {
      seg(ctx, 22.4, -8.0, 23.6, -0.8, p.cyan, 0.72);
    }
  }

  // ── 3. 前排近侧两大超重并联履带舱（3/4 透视前低后高微错落，扎实压地！） ──
  drawDrivePod(-11.0, 0.8, true);
  drawDrivePod(10.2, 3.4, true);

  // ── 4. 远侧左舷副武器 / 舰首复合重盾 (`sub[0]`) ──
  if (mods.sub.length > 0) {
    ctx.save();
    const isShield = mods.sub[0]!.id === 'towershield' || mods.sub[0]!.id === 'lightshield';
    if (isShield) {
      // 重型塔盾倾斜固装于舰体左前舷侧装甲位，完全避开上方双主炮炮线！
      ctx.translate(15.2, -9.2);
      drawE8SubModule(ctx, mods.sub[0]!, p, pal, 1.06);
    } else {
      // 近防激光/微型导弹炮塔安装于前甲板副炮位！
      ctx.translate(13.8, -13.2);
      drawE8SubModule(ctx, mods.sub[0]!, p, pal, 1.0);
    }
    ctx.restore();
  }

  // ── 5. 高耸三层战列舰棱堡主炮塔（「塔」字灵魂：巍峨如移动城楼！） ──
  // 第一层：宽厚八角旋转炮座环（Barbette）+ 正面醒目聚变炉芯视窗
  plateGrad(
    ctx,
    [[-12.6, -15.6], [-8.4, -19.2], [9.2, -19.2], [13.2, -15.4], [12.4, -10.8], [-12.0, -10.8]],
    p.topLit,
    p.shade,
    p.edge,
    0.44,
  );
  poly(ctx, [[-3.6, -17.6], [4.4, -17.6], [5.0, -13.4], [-3.2, -13.4]], p.gunDeep, p.edge, 0.34);
  ctx.beginPath();
  ctx.ellipse(0.7, -15.5, 2.7, 1.45, 0, 0, Math.PI * 2);
  ctx.fillStyle = p.cyan;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0.7, -15.5, 1.25, 0.68, 0, 0, Math.PI * 2);
  ctx.fillStyle = p.cyanCore;
  ctx.fill();

  // 第二层：高耸多面重装甲主炮塔堡垒（Citadel Turret）
  // 先画远侧第二主炮（高架上层炮位，炮管完整前伸，形成霸气双层战列舰双联重炮齐射！）
  if (mods.main.length >= 2) {
    ctx.save();
    ctx.translate(5.6 - recoil * 1.8, -30.2);
    drawE8MainWeapon(ctx, mods.main[1]!, p, pal, 1.15, 0.06);
    ctx.restore();
  }

  plateGrad(
    ctx,
    [[-11.8, -28.0], [-6.8, -32.2], [7.4, -32.0], [12.2, -27.4], [11.2, -18.8], [-11.2, -18.8]],
    p.hi,
    p.shade,
    p.edge,
    0.46,
  );
  plateGrad(ctx, [[-11.2, -27.6], [-6.4, -31.8], [7.0, -31.6], [10.6, -27.6], [-2.2, -27.4]], p.hi, p.topLit, p.seam, 0.28);
  poly(ctx, [[-10.8, -23.6], [11.0, -23.4], [10.6, -21.4], [-10.4, -21.6]], pal.lit);
  seg(ctx, -6.2, -31.4, 6.8, -31.2, p.bevelHi, 0.44);

  if (plateCount >= 1) {
    // 【HWS 外甲套壳 · 炮塔重堡颊甲】加厚六边形倾斜复合炮塔护盾！
    plateGrad(ctx, [[-14.2, -28.4], [-5.2, -31.4], [-4.6, -18.2], [-13.6, -19.2]], p.hi, p.mid, p.edge, 0.44);
    poly(ctx, [[-12.8, -24.2], [-5.6, -24.0], [-5.4, -22.2], [-12.6, -22.4]], pal.lit);
    seg(ctx, -13.4, -28.0, -5.6, -30.6, p.bevelHi, 0.42);
  }
  if (plateCount >= 2 || hasPhase) {
    // 【HWS 外甲套壳 · 2 档相位堡垒翼盾】炮塔两侧展开宏伟斜角相位重盾翼 + 青蓝高能棱线！
    plateGrad(ctx, [[-18.8, -29.8], [-12.6, -33.2], [-11.2, -20.2], [-17.4, -19.4]], p.hi, p.shade, p.edge, 0.44);
    plateGrad(ctx, [[11.6, -32.6], [17.8, -29.2], [16.4, -19.8], [10.8, -20.4]], p.topLit, p.deep, p.edge, 0.44);
    seg(ctx, -18.0, -29.2, -16.8, -20.2, p.cyan, 0.7);
    seg(ctx, 17.0, -28.8, 15.8, -20.4, p.cyan, 0.7);
  }

  // 第三层：战列舰装甲指挥舰桥（Conning Tower · 居高临下俯瞰全战场！）
  plateGrad(ctx, [[-5.6, -35.8], [5.8, -35.6], [7.2, -31.6], [-6.8, -31.6]], p.topLit, p.deep, p.edge, 0.42);
  plateGrad(ctx, [[-4.4, -39.4], [4.8, -39.2], [6.4, -35.4], [-5.2, -35.4]], p.hi, p.shade, p.edge, 0.44);
  if (plateCount >= 2 || hasPhase) {
    // 2 档外甲：舰桥顶防爆斜角眉檐
    plateGrad(ctx, [[-6.2, -39.2], [-3.2, -41.4], [5.8, -41.0], [7.6, -38.4], [-5.8, -38.6]], p.hi, p.topLit, p.edge, 0.4);
  }
  // 舰桥全景青蓝火控视窗 + 左侧单根垂直战列舰测距桅杆
  poly(ctx, [[-1.6, -37.8], [5.4, -37.6], [5.0, -36.0], [-1.4, -36.2]], p.gunDeep);
  poly(ctx, [[-0.8, -37.4], [4.8, -37.2], [4.6, -36.4], [-0.6, -36.6]], p.cyan);
  seg(ctx, 0.2, -37.0, 3.8, -36.9, p.cyanCore, 0.4);
  seg(ctx, -3.6, -39.4, -4.0, -44.2, p.steelHi, 0.56);
  seg(ctx, -5.4, -42.4, -2.4, -42.4, p.steelHi, 0.45);

  // ── 6. 近侧第一主武器（巨型双轨电磁轨道炮从主炮塔右侧霸气伸出，炮身清晰无遮挡！） ──
  if (mods.main.length > 0) {
    ctx.save();
    ctx.translate(4.6 - recoil * 2.2, -23.6);
    // 重型炮盾耳轴座
    plateGrad(ctx, [[-4.6, -3.4], [3.2, -3.4], [3.6, 3.2], [-5.0, 3.2]], p.hi, p.shade, p.edge, 0.42);
    drawE8MainWeapon(ctx, mods.main[0]!, p, pal, 1.24, 0.14);
    ctx.restore();
  }

  // ── 7. 舰桥顶置轨道打击引导阵 / 护航重装无人机 + 舰首反导穹顶光弧 ──
  drawE8DevicesLayer(
    ctx,
    mods.device,
    p,
    pal,
    [2.4, -41.4],
    [-9.2, -34.2],
    [
      [-21.4, -34.0],
      [20.6, -35.0],
    ],
    phase,
  );
  drawE8SystemLayer(ctx, mods.system, p, 2.0, -18.0, 23.0);

  ctx.restore();
  ctx.restore();
}

/* ============================================================================
 * 二、「蜂群母体」Swarm（armor_swarm · 空中重型悬浮指挥母机 · HWS 巨翼裙甲套壳）
 *
 * 彻底解决“删配件留裸素体不好看”的痛点：
 * - ① 裸机：雕塑感流线钛白蝠鲼指挥悬浮机（全景战机光电头罩 + 收腰流线推进胸 + 挺拔外八悬浮滑橇双足），
 *   即使 0 装备也是一台极其优雅的未来空天指挥机！
 * - ② +外甲（HWS 巨翼重裙套壳！）：
 *   ① 双肩展开**巨型多面后掠装甲浮游翼罩（巨翼跨度直接 +75%！）**；
 *   ② 腰胯展开**宽大三片斜切重装推进裙甲（类夜莺级宏伟气场，但 100% 原创硬核军工折面！）**；
 *   ③ 前胸扣上**厚重前探聚变散热护胸甲** + 腿部重型流线推进整流罩！
 * - ③ +推进背包：双高耸聚变主推进舱 + 后掠长距电子战尾梁稳定器；
 * - ④ 满配（支持 3×外加装备同屏共存！）：3 架重装三角翼无人机 V 字护航 + 顶置轨道打击引导阵 + 护盾投影仪 + 副武导弹巢！
 * ============================================================================ */
function paintE8Swarm(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const p = getE8Pal(opts.dim);
  const mods: SplitModules = splitFrameModules(opts);
  const { swing, recoil, phase } = strideOf(opts);
  const hasPlate = mods.plate.length > 0;
  const floatY = -3.0 + Math.sin(phase) * 0.9;

  ctx.save();
  ctx.scale(opts.facing, 1);

  // 空中悬浮投影 + 青蓝反重力尾流光斑
  groundShadow(ctx, 0.0, 1.4, hasPlate ? 15.2 : 11.4, 4.4, true);
  ctx.fillStyle = p.cyanSoft;
  ctx.beginPath();
  ctx.ellipse(-0.4, 1.6, hasPlate ? 8.8 : 6.2, 2.1, 0.04, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(0, floatY);

  // ── 1. 背部聚变推进舱与尾梁稳定器 ──
  drawE8PackLayer(ctx, mods.pack, p, pal, -1.6, -20.0, 'swarm');

  // ── 2. 远侧悬浮推进腿（挺拔外展悬浮滑橇姿，绝无 X 腿！） ──
  ctx.save();
  ctx.translate(-swing * 0.7, 0);
  plateGrad(ctx, [[1.8, -13.2], [5.4, -12.8], [7.8, -7.2], [4.2, -7.4]], p.lit, p.deep, p.edge, 0.36);
  jointDisc(ctx, 6.0, -7.2, 1.15, p, true);
  plateGrad(ctx, [[4.4, -7.2], [7.6, -6.8], [9.4, -1.2], [6.2, -1.6]], p.mid, p.deep, p.edge, 0.36);
  if (hasPlate) {
    // 【HWS 外甲套壳】远侧重型悬浮推进整流腿罩
    plateGrad(ctx, [[4.2, -9.2], [9.0, -8.2], [11.2, -1.0], [6.6, -1.4]], p.topLit, p.shade, p.edge, 0.4);
  }
  // 悬浮喷口足底
  poly(ctx, [[5.4, -1.6], [10.4, -1.0], [10.0, 0.6], [5.2, 0.2]], p.gunDark, p.edge, 0.34);
  seg(ctx, 6.2, 0.5, 9.2, 0.8, p.cyan, 0.55);
  ctx.restore();

  // ── 3. 远侧左臂 + 巨型右后掠浮游装甲翼罩 (`plate`) + 副武器 (`sub`) ──
  ctx.save();
  ctx.translate(5.8, -20.4);
  if (hasPlate) {
    // 【HWS 外甲套壳】远侧巨型后掠装甲浮游翼罩（Wing-Binder！）
    plateGrad(
      ctx,
      [[-0.8, -4.6], [12.8, -7.6], [15.4, -1.2], [11.2, 4.6], [0.4, 2.2]],
      p.topLit,
      p.deep,
      p.edge,
      0.42,
    );
    poly(ctx, [[2.6, -4.2], [10.8, -5.8], [11.6, -3.4], [3.2, -2.0]], pal.mid);
    seg(ctx, 2.4, -1.0, 13.6, -2.6, p.cyan, 0.5);
  } else {
    // 裸机精致流线肩翼
    plateGrad(ctx, [[-1.0, -2.2], [3.4, -2.4], [4.2, 1.4], [-0.8, 1.4]], p.lit, p.deep, p.edge, 0.36);
  }
  poly(ctx, [[1.0, 1.4], [3.6, 1.6], [4.8, 5.8], [2.2, 5.6]], p.gunMid, p.edge, 0.34);
  plateGrad(ctx, [[2.0, 5.0], [5.2, 5.2], [5.8, 9.2], [2.8, 9.0]], p.topLit, p.shade, p.edge, 0.36);
  if (mods.sub.length > 0) {
    ctx.save();
    ctx.translate(4.8, 6.4);
    drawE8SubModule(ctx, mods.sub[0]!, p, pal, 0.98);
    ctx.restore();
  }
  ctx.restore();

  // ── 4. 雕塑感悬浮指挥躯干 + 流线基础推进尾裙 ──
  poly(ctx, [[-2.8, -16.6], [3.2, -16.6], [2.6, -13.2], [-2.4, -13.2]], p.gunDark, p.edge, 0.34);
  // 裸机精巧后掠尾裙与骨盆甲
  plateGrad(ctx, [[-5.6, -13.8], [5.8, -13.8], [4.6, -9.8], [-4.8, -9.8]], p.topLit, p.shade, p.edge, 0.38);
  poly(ctx, [[-1.4, -13.8], [1.8, -13.8], [1.4, -9.4], [-1.2, -9.4]], p.hi, p.seam, 0.24);

  // 基础流线指挥主胸（珠光钛白受光面 + 阵营V形胸纹 + 中央聚变核心条）
  plateGrad(ctx, [[-5.6, -21.6], [5.4, -21.6], [6.4, -17.6], [3.6, -15.0], [-3.6, -15.0], [-6.0, -17.8]], p.hi, p.shade, p.edge, 0.42);
  plateGrad(ctx, [[-5.2, -21.2], [1.2, -21.2], [0.8, -15.6], [-5.2, -17.6]], p.hi, p.topLit, p.seam, 0.24);
  poly(ctx, [[-5.0, -19.2], [5.4, -19.0], [5.0, -17.6], [-4.8, -17.8]], pal.lit);
  seg(ctx, -1.6, -16.4, 2.0, -16.4, p.cyan, 0.72);

  if (hasPlate) {
    // 【HWS 外甲套壳】① 重装前探指挥大胸罩（饱满厚重 + 聚变进气冷却槽！）
    plateGrad(
      ctx,
      [[-6.8, -21.8], [6.6, -21.8], [8.6, -17.2], [5.6, -13.8], [-5.2, -14.0], [-7.6, -17.6]],
      p.hi,
      p.shade,
      p.edge,
      0.44,
    );
    poly(ctx, [[-6.0, -19.6], [7.0, -19.2], [6.6, -17.6], [-5.8, -18.0]], pal.lit);
    poly(ctx, [[-2.4, -17.0], [3.0, -17.0], [2.6, -15.4], [-2.0, -15.4]], p.gunDeep);
    seg(ctx, -1.8, -16.2, 2.2, -16.2, p.cyan, 0.75);
    seg(ctx, -6.2, -21.4, 6.0, -21.4, p.bevelHi, 0.42);

    // 【HWS 外甲套壳】② 标志性宽大三片斜掠重装推进大裙甲（流线切角收锋，宏伟不显笨方！）
    plateGrad(ctx, [[-11.8, -14.0], [-4.0, -14.4], [-3.2, -6.8], [-10.8, -8.2], [-12.6, -11.4]], p.hi, p.shade, p.edge, 0.42);
    plateGrad(ctx, [[-3.4, -14.4], [4.0, -14.4], [3.6, -6.2], [-3.0, -6.2]], p.hi, p.mid, p.edge, 0.42);
    plateGrad(ctx, [[4.4, -14.2], [11.2, -13.6], [11.8, -10.4], [10.4, -8.0], [4.0, -7.2]], p.mid, p.deep, p.edge, 0.4);
    // 裙甲边缘高能推进蓝纹与阵营标识
    poly(ctx, [[-10.6, -11.4], [-4.6, -11.8], [-4.4, -10.4], [-10.8, -10.0]], pal.lit);
    seg(ctx, -11.4, -8.8, -4.0, -7.6, p.cyan, 0.5);
    seg(ctx, 4.6, -7.8, 10.8, -8.4, p.cyan, 0.45);
  }

  // ── 5. 蝠鲼战机式流线指挥头罩（无高达 V 角、无独眼！未来感宽幅全景光电面罩） ──
  poly(ctx, [[-2.0, -23.0], [2.2, -23.0], [2.6, -21.4], [-2.4, -21.4]], p.gunDark, p.edge, 0.34);
  plateGrad(
    ctx,
    [[-4.2, -24.4], [-1.8, -27.4], [2.4, -27.0], [5.2, -24.0], [3.4, -22.2], [-2.8, -22.4]],
    p.hi,
    p.shade,
    p.edge,
    0.4,
  );
  // 宽幅流线全景光电面罩
  poly(ctx, [[-0.6, -24.9], [4.6, -24.3], [4.0, -23.0], [-0.4, -23.5]], p.gunDeep);
  poly(ctx, [[-0.1, -24.5], [4.1, -24.0], [3.6, -23.3], [0.1, -23.7]], p.cyan);
  seg(ctx, 0.6, -24.1, 3.2, -23.8, p.cyanCore, 0.42);
  // 后掠流线通信鳍（贴合头顶后缘，绝非 V 角）
  plateGrad(ctx, [[-3.4, -26.4], [-6.2, -28.2], [-4.8, -24.6], [-2.4, -24.8]], p.topLit, p.shade, p.edge, 0.3);

  // ── 6. 近侧悬浮推进腿（挺拔外展 A 字悬浮姿态！） ──
  ctx.save();
  ctx.translate(swing * 0.7, 0);
  plateGrad(ctx, [[-4.8, -12.8], [-1.2, -12.6], [-3.6, -7.0], [-7.4, -7.2]], p.hi, p.mid, p.edge, 0.38);
  jointDisc(ctx, -5.6, -7.0, 1.25, p, true);
  plateGrad(ctx, [[-7.2, -6.8], [-3.8, -6.6], [-5.2, -1.0], [-8.4, -1.4]], p.topLit, p.shade, p.edge, 0.38);
  if (hasPlate) {
    // 【HWS 外甲套壳】近侧重型悬浮整流护胫与锐角膝甲
    plateGrad(ctx, [[-9.2, -9.4], [-2.8, -8.4], [-3.8, -0.6], [-10.4, -1.2]], p.hi, p.shade, p.edge, 0.42);
    seg(ctx, -8.6, -8.8, -9.6, -1.4, p.bevelHi, 0.38);
    seg(ctx, -8.0, -5.0, -4.4, -4.6, p.cyan, 0.48);
  }
  poly(ctx, [[-9.8, -1.4], [-3.6, -0.8], [-3.2, 0.8], [-9.4, 0.4]], p.gunDark, p.edge, 0.36);
  seg(ctx, -8.8, 0.6, -4.4, 0.9, p.cyan, 0.6);
  ctx.restore();

  // ── 7. 近侧右臂 + 标志性巨型左后掠装甲浮游翼罩 (`plate`) ──
  ctx.save();
  ctx.translate(-6.2, -20.6);
  ctx.rotate(-recoil * 0.14);
  if (hasPlate) {
    // 【HWS 外甲套壳】近侧巨型多面后掠装甲浮游翼罩（整机最具辨识度的宏伟母舰剪影！）
    plateGrad(
      ctx,
      [[-17.2, -8.4], [-1.6, -5.0], [2.4, -3.4], [2.8, 2.4], [-11.8, 5.2], [-18.4, -1.4]],
      p.hi,
      p.shade,
      p.edge,
      0.46,
    );
    plateGrad(ctx, [[-16.4, -7.8], [-1.8, -4.6], [-1.4, -0.2], [-16.8, -1.8]], p.hi, p.topLit, p.seam, 0.28);
    poly(ctx, [[-13.8, -5.6], [-3.4, -3.2], [-3.0, -0.8], [-13.4, -2.8]], pal.lit);
    seg(ctx, -16.4, -7.8, -2.0, -4.6, p.bevelHi, 0.46);
    // 翼罩内部嵌入式浮游无人机发射口青蓝光槽
    seg(ctx, -14.8, -0.6, -4.2, 1.4, p.cyan, 0.62);
  } else {
    plateGrad(ctx, [[-3.8, -2.4], [1.8, -2.4], [2.2, 1.6], [-3.6, 1.4]], p.hi, p.mid, p.edge, 0.38);
  }
  poly(ctx, [[-3.6, 1.4], [-0.8, 1.4], [-0.2, 5.6], [-3.0, 5.6]], p.gunMid, p.edge, 0.34);
  plateGrad(ctx, [[-3.4, 5.0], [-0.2, 4.8], [1.6, 9.0], [-1.4, 9.2]], p.hi, p.shade, p.edge, 0.38);
  poly(ctx, [[-1.0, 8.8], [1.6, 8.6], [1.8, 10.2], [-0.8, 10.4]], p.gunDark, p.edge, 0.32);
  ctx.restore();

  // ── 8. 最多 3 件外加装备同屏共存（3 架重装蜂群机宽阔 V 字编队 + 右肩顶轨道引导 + 左肩顶护盾投影，互不拥挤！） ──
  drawE8DevicesLayer(
    ctx,
    mods.device,
    p,
    pal,
    [8.2, -31.2],
    [-8.6, -30.6],
    [
      [-21.2, -29.2],
      [19.2, -29.4],
      [-0.6, -36.2],
    ],
    phase,
  );
  drawE8SystemLayer(ctx, mods.system, p, 0, -16.0, 15.8);

  ctx.restore();
  ctx.restore();
}

/* ============================================================================
 * 三、「猎手」Hunter（armor_hunter · 4.3 头身 · 超高速隐身刃翼截击机 · 挺拔 A 字站姿）
 *
 * - ① 裸机：修长锋利的 4.3 头身珠光钛/曜石碳高速悬浮截击机，挺拔外展 A 字悬浮腿（绝无 X 腿！），
 *   隐身战机窄缝护目镜 + 后掠碳纤颊翼（零高达 V 角！）；
 * - ② +外甲（HWS 超音速整流刃甲套壳！）：
 *   ① 锐利前探超音速战机机鼻胸罩；
 *   ② 双侧大幅外扩双层刃翼重肩罩（肩宽瞬间暴涨 +48%！）；
 *   ③ 双侧后掠刀锋腰裙翼 + 锐利破风护膝与小腿推进整流罩！
 * - ③ +推进背包：宽大可变几何双掠等离子三角飞翼 + 蓝白加力尾焰；
 * - ④ 满配：右臂高能等离子刃/激光阵列 + 左臂与腰侧双副武（近防激光/轻盾 + 微型导弹巢）+ 相位折跃残影 + 护航重装无人机！
 * ============================================================================ */
function paintE8Hunter(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const p = getE8Pal(opts.dim);
  const mods: SplitModules = splitFrameModules(opts);
  const { swing, recoil, phase } = strideOf(opts);
  const hasPlate = mods.plate.length > 0;
  const floatY = -3.2 + Math.sin(phase) * 0.85;

  ctx.save();
  ctx.scale(opts.facing, 1);

  groundShadow(ctx, 0.0, 1.2, hasPlate ? 12.2 : 10.0, 3.6, true);
  ctx.fillStyle = p.cyanSoft;
  ctx.beginPath();
  ctx.ellipse(-0.4, 1.4, 6.0, 1.6, 0.04, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(0, floatY);

  // ── 1. 背部超音速双掠等离子三角飞翼 ──
  drawE8PackLayer(ctx, mods.pack, p, pal, -2.0, -19.6, 'hunter');

  // ── 2. 远侧高速悬浮腿（挺拔外展 A 字站姿，零 X 腿！） ──
  ctx.save();
  ctx.translate(-swing * 0.9, 0);
  plateGrad(ctx, [[1.4, -12.8], [4.6, -12.6], [7.2, -7.2], [4.0, -7.4]], p.lit, p.deep, p.edge, 0.36);
  jointDisc(ctx, 5.6, -7.3, 1.15, p, true);
  plateGrad(ctx, [[4.2, -7.2], [7.0, -7.0], [8.8, -1.2], [5.8, -1.4]], p.mid, p.deep, p.edge, 0.36);
  if (hasPlate) {
    // 【HWS 外甲套壳】远侧锐角破风膝刃 + 流线推进护胫
    plateGrad(ctx, [[4.0, -10.2], [8.8, -8.8], [8.0, -5.2], [3.8, -6.6]], p.topLit, p.shade, p.edge, 0.38);
    plateGrad(ctx, [[5.4, -6.4], [8.8, -5.4], [10.4, -0.8], [6.6, -1.2]], p.lit, p.shade, p.edge, 0.38);
  }
  poly(ctx, [[5.2, -1.6], [10.4, -1.0], [11.2, 0.4], [5.0, 0.2]], p.gunDark, p.edge, 0.34);
  seg(ctx, 6.0, 0.4, 9.6, 0.6, p.cyan, 0.48);
  ctx.restore();

  // ── 3. 远侧左臂（外展留负空间）+ 双层刃翼肩罩 + 第一副武器 (`sub[0]`) ──
  ctx.save();
  ctx.translate(4.8, -20.2);
  plateGrad(ctx, [[-1.0, -2.0], [2.6, -1.8], [3.2, 1.2], [-0.8, 1.0]], p.lit, p.deep, p.edge, 0.36);
  if (hasPlate) {
    // 【HWS 外甲套壳】远侧大展角超音速双层刃翼肩罩！
    plateGrad(ctx, [[-1.2, -3.6], [7.4, -5.4], [6.4, 0.2], [-0.8, 1.6]], p.topLit, p.shade, p.edge, 0.4);
    poly(ctx, [[1.4, -3.2], [5.2, -4.0], [4.8, -2.0], [1.2, -1.4]], pal.lit);
    seg(ctx, -0.6, -3.4, 6.8, -5.0, p.bevelHi, 0.36);
  }
  poly(ctx, [[0.8, 1.0], [2.8, 1.2], [4.4, 5.4], [2.2, 5.4]], p.gunMid, p.edge, 0.32);
  jointDisc(ctx, 3.4, 5.2, 0.92, p);
  plateGrad(ctx, [[2.2, 4.8], [5.0, 5.0], [5.8, 9.0], [3.2, 8.8]], p.topLit, p.shade, p.edge, 0.36);
  if (mods.sub.length > 0) {
    ctx.save();
    ctx.translate(4.8, 6.2);
    drawE8SubModule(ctx, mods.sub[0]!, p, pal, 0.94);
    ctx.restore();
  } else {
    poly(ctx, [[3.4, 8.6], [5.6, 8.8], [5.2, 10.4], [3.2, 10.2]], p.gunDark, p.edge, 0.32);
  }
  ctx.restore();

  // ── 4. 纤细碳钢收腰 + 立体骨盆 + 超音速流线主胸 ──
  poly(ctx, [[-2.2, -16.8], [2.6, -16.8], [2.0, -13.2], [-1.8, -13.2]], p.gunDark, p.edge, 0.34);
  seg(ctx, -1.1, -16.4, -0.8, -13.6, p.cyan, 0.42);
  seg(ctx, 1.2, -16.4, 0.9, -13.6, p.cyan, 0.42);
  plateGrad(ctx, [[-3.2, -14.0], [3.6, -14.0], [2.6, -10.4], [-2.2, -10.4]], p.topLit, p.shade, p.edge, 0.36);
  poly(ctx, [[-0.6, -14.0], [1.4, -14.0], [1.0, -10.2], [-0.4, -10.2]], p.hi, p.seam, 0.24);

  // 裸机雕塑流线胸甲
  plateGrad(ctx, [[-4.8, -21.4], [4.4, -21.4], [5.4, -17.8], [2.8, -15.6], [-2.8, -15.6], [-5.0, -18.2]], p.hi, p.shade, p.edge, 0.4);
  plateGrad(ctx, [[-4.4, -21.0], [0.8, -21.0], [0.6, -16.2], [-4.2, -17.6]], p.hi, p.topLit, p.seam, 0.24);
  poly(ctx, [[-4.2, -19.2], [4.6, -18.8], [4.4, -17.6], [-4.0, -18.0]], pal.lit);

  if (hasPlate) {
    // 【HWS 外甲套壳】① 极锐利前探隐身战机机鼻大胸罩 + 高能进气缝！
    plateGrad(
      ctx,
      [[-5.8, -21.4], [5.6, -21.6], [8.0, -17.2], [4.8, -14.2], [-4.0, -14.4], [-6.4, -17.8]],
      p.hi,
      p.shade,
      p.edge,
      0.44,
    );
    poly(ctx, [[-5.0, -19.6], [6.4, -19.0], [6.0, -17.6], [-4.8, -18.2]], pal.lit);
    seg(ctx, -4.2, -16.4, -1.2, -16.4, p.cyan, 0.56);
    seg(ctx, 2.0, -16.2, 5.2, -16.2, p.cyan, 0.56);
    seg(ctx, -5.2, -21.0, 5.2, -21.2, p.bevelHi, 0.42);

    // 【HWS 外甲套壳】② 双侧高速刀锋侧裙翼 + 重型前护裆甲！
    plateGrad(ctx, [[-8.6, -14.8], [-2.6, -14.8], [-1.8, -9.2], [-8.0, -10.8]], p.hi, p.shade, p.edge, 0.4);
    seg(ctx, -8.0, -14.2, -7.4, -11.0, p.cyan, 0.48);
    plateGrad(ctx, [[-1.6, -14.4], [4.6, -14.4], [5.0, -9.4], [-1.4, -9.6]], p.topLit, p.shade, p.edge, 0.38);
  }

  // ── 5. 隐身战机锐角截击头盔（窄缝护目镜 + 双侧后掠碳纤颊翼 · 绝无 V 角！） ──
  poly(ctx, [[-1.6, -22.8], [1.8, -22.8], [2.2, -21.2], [-2.0, -21.2]], p.gunDark, p.edge, 0.32);
  plateGrad(
    ctx,
    [[-3.2, -24.4], [-1.4, -27.4], [2.2, -27.0], [4.2, -24.2], [2.8, -22.2], [-2.0, -22.4]],
    p.hi,
    p.shade,
    p.edge,
    0.38,
  );
  // 贴耳后掠碳纤进气颊鳍（向后贴头平掠，绝不是高达额头 V 天线）
  poly(ctx, [[-2.4, -26.0], [-5.2, -27.0], [-4.2, -24.8], [-2.0, -24.8]], p.gunLit, p.edge, 0.28);
  // 锐利隐身战机光电窄缝
  poly(ctx, [[0.0, -24.9], [4.0, -24.4], [3.5, -23.1], [0.2, -23.5]], p.gunDeep);
  poly(ctx, [[0.4, -24.5], [3.5, -24.1], [3.2, -23.4], [0.5, -23.7]], p.cyan);
  seg(ctx, 1.0, -24.1, 2.8, -23.9, p.cyanCore, 0.38);

  // ── 6. 近侧高速悬浮腿（挺拔外展 A 字英雄站姿 + HWS 破风锐角膝刃与护胫！） ──
  ctx.save();
  ctx.translate(swing * 0.9, 0);
  plateGrad(ctx, [[-4.4, -12.8], [-1.0, -12.6], [-3.4, -7.2], [-6.8, -7.4]], p.hi, p.mid, p.edge, 0.38);
  seg(ctx, -4.4, -12.2, -6.0, -7.8, p.bevelHi, 0.36);
  jointDisc(ctx, -5.2, -7.2, 1.3, p, true);
  plateGrad(ctx, [[-6.8, -7.0], [-3.6, -6.8], [-4.8, -1.2], [-8.0, -1.4]], p.topLit, p.shade, p.edge, 0.38);
  if (hasPlate) {
    // 【HWS 外甲套壳】③ 超锐角前探突击膝刃 + 宽大流线小腿推进整流罩！
    plateGrad(ctx, [[-8.6, -10.4], [-2.0, -9.2], [-2.8, -5.0], [-8.8, -6.4]], p.hi, p.mid, p.edge, 0.42);
    poly(ctx, [[-7.6, -9.2], [-2.8, -8.4], [-3.0, -7.2], [-7.8, -8.0]], pal.lit);
    plateGrad(ctx, [[-9.2, -6.2], [-3.4, -5.6], [-4.4, -0.4], [-10.0, -1.0]], p.hi, p.shade, p.edge, 0.42);
    seg(ctx, -8.6, -5.8, -9.4, -1.2, p.bevelHi, 0.4);
    seg(ctx, -8.2, -2.6, -4.8, -2.2, p.cyan, 0.48);
  }
  poly(ctx, [[-9.6, -1.4], [-3.2, -1.0], [-2.4, 0.6], [-10.0, 0.6]], p.gunDark, p.edge, 0.36);
  seg(ctx, -8.8, 0.7, -3.6, 0.8, p.cyan, 0.56);
  ctx.restore();

  // ── 7. 若装备第二件副武器 (`sub[1]`)：带坚固肩部吊臂的斜挂微导弹巢/近防炮！ ──
  if (mods.sub.length >= 2) {
    ctx.save();
    ctx.translate(4.8, -25.8);
    seg(ctx, -0.8, 1.8, -1.6, 5.4, p.gunDark, 1.45);
    drawE8SubModule(ctx, mods.sub[1]!, p, pal, 0.84);
    ctx.restore();
  }

  // ── 8. 近侧右臂（外展留负空间）+ 双层刃翼大肩罩 + 主武器 (`plasmaedge` / `laserarray`) ──
  ctx.save();
  ctx.translate(-5.4, -20.2);
  ctx.rotate(-recoil * 0.24);
  plateGrad(ctx, [[-3.2, -2.0], [1.6, -2.2], [2.0, 1.4], [-3.4, 1.2]], p.hi, p.mid, p.edge, 0.38);
  if (hasPlate) {
    // 【HWS 外甲套壳】④ 近侧超音速大展角双层刃翼重肩罩！
    plateGrad(ctx, [[-8.6, -5.6], [2.4, -3.6], [2.8, 1.8], [-5.8, 2.4]], p.hi, p.shade, p.edge, 0.44);
    poly(ctx, [[-6.0, -3.8], [-1.2, -2.8], [-0.6, 1.0], [-4.6, 1.4]], pal.lit);
    seg(ctx, -8.0, -5.2, 1.8, -3.4, p.bevelHi, 0.42);
    seg(ctx, -7.2, -1.6, -4.6, 1.6, p.cyan, 0.46);
  }
  poly(ctx, [[-3.6, 1.2], [-1.0, 1.2], [-0.4, 5.4], [-3.0, 5.4]], p.gunMid, p.edge, 0.34);
  jointDisc(ctx, -1.7, 5.2, 1.0, p);
  plateGrad(ctx, [[-3.2, 5.0], [-0.2, 4.8], [1.8, 8.8], [-1.2, 9.2]], p.hi, p.shade, p.edge, 0.38);
  if (mods.main.length > 0) {
    ctx.save();
    ctx.translate(1.2 - recoil * 1.4, 8.2);
    drawE8MainWeapon(ctx, mods.main[0]!, p, pal, 0.96, 0.42);
    ctx.restore();
  } else {
    poly(ctx, [[-0.8, 8.8], [1.8, 8.4], [2.0, 10.2], [-0.4, 10.4]], p.gunDark, p.edge, 0.34);
  }
  ctx.restore();

  // ── 9. 双外加装备（相位折跃残影 + 翼尖上方护航重装无人机）与柔和护盾弧 ──
  drawE8DevicesLayer(
    ctx,
    mods.device,
    p,
    pal,
    [4.4, -26.4],
    [-5.2, -25.2],
    [
      [-15.6, -29.8],
      [14.2, -29.8],
    ],
    phase,
  );
  drawE8SystemLayer(ctx, mods.system, p, 0, -15.2, 13.6);

  ctx.restore();
  ctx.restore();
}

export const E8_MECHA_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  armor_tower: { paint: paintE8Tower, ringRx: 25.0, ringRy: 10.4, barY: 9.2, hitTop: 44 },
  armor_swarm: { paint: paintE8Swarm, ringRx: 15.2, ringRy: 6.2, barY: 6.4, hitTop: 33 },
  armor_hunter: { paint: paintE8Hunter, ringRx: 13.4, ringRy: 5.6, barY: 6.0, hitTop: 32 },
};
