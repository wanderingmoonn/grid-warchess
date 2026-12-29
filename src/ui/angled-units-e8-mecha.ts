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

function strideOf(opts: AngledUnitPaintOpts): {
  swing: number;
  bob: number;
  recoil: number;
  recoilBack: number;
  windup: number;
  phase: number;
  marchLean: number;
  flameBoost: number;
  travel: number;
} {
  const marchPhase = opts.march?.front.phase ?? 0;
  const weight = opts.march?.front.weight ?? 0;
  const swing = Math.sin(marchPhase) * weight;
  const bob = opts.march ? Math.abs(Math.cos(marchPhase)) * weight * -0.8 : 0;
  const recoil = opts.pose?.joints?.front.strike ?? 0;
  const recoilBack = opts.pose?.joints?.back.strike ?? recoil;
  const windup = opts.pose?.joints?.front.load ?? 0;
  const liveAnim = Boolean(opts.idle || opts.march || opts.pose);
  const phase = opts.idle ? opts.idle.wheel * 2.4 : opts.march ? marchPhase * 1.2 : 0;
  const marchLean = weight * 0.065 + (opts.pose?.joints?.front.lean ?? 0) * 0.35;
  const flameBoost = liveAnim ? 0.92 + 0.18 * Math.sin(phase * 4.2) + weight * 0.38 + recoil * 0.35 : 1;
  const travel = opts.march?.travel ?? 0;
  return { swing, bob, recoil, recoilBack, windup, phase, marchLean, flameBoost, travel };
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
  flameBoost = 1,
  animPhase = 0,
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
      // 方案 A 反重力悬浮态：车尾展开双斜掠反重力稳定翼（底盘四组履带同步变形为四联扁平反重力涵道推进舱！）
      plateGrad(ctx, [[-23.6, -12.8], [-14.2, -16.2], [-13.2, -9.8], [-24.4, -8.4]], p.hi, p.shade, p.edge, 0.4);
      poly(ctx, [[-21.8, -11.8], [-15.2, -14.2], [-14.8, -12.4], [-21.4, -10.2]], pal.lit);
      if (live) {
        seg(ctx, -23.0, -8.8, -14.2, -10.0, p.cyan, 0.72);
        poly(ctx, [[-23.0, -8.4], [-17.0, -9.2], [-21.0, -3.4]], p.cyanSoft);
      }
    } else if (pack.id === 'radarpack') {
      // 炮塔尾折叠相控阵雷达板（待机微幅扫描摆动）
      const pan = animPhase ? Math.sin(animPhase * 0.9) * 0.08 : 0;
      seg(ctx, -14.0, -16.0, -16.8, -24.2, p.gunLit, 1.25);
      ctx.save();
      ctx.translate(-16.8, -22.6);
      ctx.rotate(pan);
      ctx.translate(16.8, 22.6);
      plateGrad(ctx, [[-22.6, -24.4], [-12.6, -26.8], [-11.4, -20.8], [-21.4, -18.8]], p.hi, p.shade, p.edge, 0.38);
      poly(ctx, [[-21.2, -23.6], [-13.6, -25.6], [-12.6, -21.4], [-20.2, -19.8]], p.gunDeep);
      if (live) {
        seg(ctx, -20.2, -22.6, -14.0, -24.2, p.cyan, 0.45);
        seg(ctx, -19.6, -21.0, -13.4, -22.6, p.cyan, 0.45);
      }
      ctx.restore();
    } else {
      // 车尾双联聚变矢量加力推进舱（天启重坦尾部高速涡轮喷口！）
      plateGrad(ctx, [[-22.6, -12.6], [-14.4, -15.4], [-13.6, -7.8], [-21.8, -7.2]], p.hi, p.shade, p.edge, 0.4);
      poly(ctx, [[-21.2, -11.4], [-15.8, -13.2], [-15.4, -10.6], [-20.8, -9.0]], p.gunDeep);
      if (live) {
        seg(ctx, -20.4, -10.2, -16.2, -11.6, p.cyan, 0.65);
        const tailX = -22.2 - 4.2 * flameBoost;
        poly(ctx, [[-22.2, -7.6], [-17.4, -7.8], [tailX, -4.6]], p.cyanSoft);
        poly(ctx, [[-21.6, -7.8], [-18.4, -8.0], [-21.6 - 2.6 * flameBoost, -5.8]], p.cyan);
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
      const fl = 6.0 * flameBoost;
      poly(ctx, [[-10.2, -1.8], [-6.2, -1.8], [-9.2, -1.8 + fl]], p.cyanSoft);
      poly(ctx, [[-9.4, -1.8], [-7.0, -1.8], [-8.8, -1.8 + fl * 0.73]], p.cyan);
      poly(ctx, [[5.4, -1.8], [9.2, -1.8], [8.2, -1.8 + fl * 0.93]], p.cyanSoft);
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
    // 高能蓝白等离子加力尾焰（随速度与待机动态脉动）
    const fl = 5.4 * flameBoost;
    poly(ctx, [[-4.8, 2.2], [-1.8, 2.2], [-4.4, 2.2 + fl]], p.cyanSoft);
    poly(ctx, [[-4.0, 2.2], [-2.5, 2.2], [-3.8, 2.2 + fl * 0.63]], p.cyan);
    poly(ctx, [[0.0, 2.2], [2.6, 2.2], [1.0, 2.2 + fl * 0.89]], p.cyanSoft);
    poly(ctx, [[0.6, 2.2], [2.0, 2.2], [1.2, 2.2 + fl * 0.55]], p.cyan);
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
 * 一、「塔」Tower（armor_tower · 2×2 占地 · 天启/猛犸式超宽低矮双联重坦）
 *
 * 选定方案 A：彻底摒弃“叠蛋糕式臃肿”，主打 **低重心、高长宽比、前后四履带机械负空间 + 平列双超长主炮**：
 * - ① 裸机：四组前后外探装甲履带舱（中间留出深影底盘负空间与露轮窗）+ 低矮楔形主车体 + 低矮锐角六边形主炮塔；
 * - ② +外甲（支持 1~2 档 HWS 渐进叠甲！）：
 *   · 1 档：四履带斜切反应侧裙（护上半、露下轮，利落不发胖）+ 尖锐破障楔形车首重甲 + 炮塔复合侧甲；
 *   · 2 档（双甲/相位甲）：炮塔两侧大斜角间隙相位翼盾 + 发光青蓝相位棱边 + 车首/侧裙高能防爆边条！
 * - ③ +推进背包：`antigrav` 使四组履带变身为扁平反重力涵道浮空舱并全车升空；`vector`/`booster` 车尾加装双矢量喷口；
 * - ④ 全槽位精准挂点：
 *   · `main[0]` + `main[1]`：主炮塔平列双超长重炮（远侧高一格、近侧低一格，经典天启双炮齐射，3/4 遮挡精准）；
 *   · `sub[0]`：护盾类（塔盾/轻盾）斜挂于左前车首侧舷不挡炮管；武器类（微导弹巢/近防激光）固装于炮塔尾高置副炮台；
 *   · `device[0]`：炮塔顶轨道引导阵（垂直金色引导光束）或两翼伴飞重装无人机 / 炮塔尾护盾投影；
 *   · `system`：柔和反导穹顶前弧光晕 / 聚变超载核心金芒。
 * ============================================================================ */
function paintE8Tower(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const p = getE8Pal(opts.dim);
  const mods: SplitModules = splitFrameModules(opts);
  const { swing, bob, recoil, recoilBack, phase, marchLean, flameBoost, travel } = strideOf(opts);
  const plateCount = mods.plate.length;
  const hasPhase = mods.plate.some((m) => m.id === 'phasearmor');
  const hasAntiGrav = mods.pack.some((m) => m.id === 'antigrav' && !m.offline);
  const airborne = opts.airborne || hasAntiGrav;
  const floatY = airborne ? -4.2 + Math.sin(phase) * 0.85 : bob * 0.45;
  const treadShift = airborne ? 0 : Math.sin(swing * 3.2) * 0.75;
  const wheelAngle = travel * 0.35;

  ctx.save();
  ctx.scale(opts.facing, 1);

  // 2×2 超宽低矮接地投影 + 反重力悬浮等离子光环
  groundShadow(ctx, 0.6, 3.2, plateCount > 0 ? 25.4 : 23.6, 9.4, airborne);
  if (airborne) {
    const hoverG = ctx.createRadialGradient(0.4, 3.2, 2.8, 0.4, 3.2, 20.4);
    hoverG.addColorStop(0, 'rgba(59, 240, 255, 0.34)');
    hoverG.addColorStop(0.7, 'rgba(59, 240, 255, 0.14)');
    hoverG.addColorStop(1, 'rgba(59, 240, 255, 0)');
    ctx.fillStyle = hoverG;
    ctx.beginPath();
    ctx.ellipse(0.4, 3.2, 20.4, 7.2, 0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = p.cyan;
    ctx.lineWidth = 0.62;
    ctx.beginPath();
    ctx.ellipse(0.4, 3.2, 16.0, 5.5, 0.05, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(0, floatY);
  if (marchLean && airborne) {
    ctx.translate(0, -10);
    ctx.rotate(marchLean * 0.45);
    ctx.translate(0, 10);
  }

  /** 绘制单组天启式外探装甲履带舱（地面露轮机械感 / 反重力态变形为扁平涵道浮空翼舱！） */
  const drawTrackPod = (cx: number, cy: number, front: boolean, w: number): void => {
    ctx.save();
    ctx.translate(cx, cy);
    const cHi = front ? p.hi : p.lit;
    const cMid = front ? p.topLit : p.mid;
    const cDark = front ? p.shade : p.deep;

    if (airborne) {
      // 【反重力悬浮重坦态】扁平六角反重力涵道浮空舱 + 底部高能青蓝等离子推进盘
      plateGrad(ctx, [[-w, -2.1], [w, -2.1], [w + 1.6, 1.4], [-w - 1.6, 1.4]], cHi, cDark, p.edge, 0.4);
      poly(ctx, [[-w + 1.4, -1.4], [w - 1.4, -1.4], [w - 1.2, -0.3], [-w + 1.2, -0.3]], front ? pal.lit : pal.mid);
      poly(ctx, [[-w + 0.2, 1.4], [w - 0.2, 1.4], [w - 1.2, 2.8], [-w + 1.2, 2.8]], p.gunDark, p.edge, 0.32);
      seg(ctx, -w + 1.4, 2.1, w - 1.4, 2.1, p.cyan, 0.92);
      seg(ctx, -w + 2.8, 2.1, w - 2.8, 2.1, p.cyanCore, 0.36);
      ctx.fillStyle = p.cyanSoft;
      ctx.beginPath();
      ctx.ellipse(0, 3.6, w * 0.85, 1.55, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 【地面天启四履带态】低矮锐角装甲履带 + 清晰露轮负重轮窗（零发胖！）
      poly(ctx, [[-w, -1.4], [w, -1.4], [w + 1.5, 1.0], [w - 0.5, 3.6], [-w + 0.5, 3.6], [-w - 1.5, 1.0]], p.gunDark, p.edge, 0.42);
      poly(ctx, [[-w + 1.2, 0.2], [w - 1.2, 0.2], [w - 1.8, 2.7], [-w + 1.8, 2.7]], p.gunDeep);
      const wheelXs = front ? [-w * 0.62, -w * 0.2, w * 0.22, w * 0.62] : [-w * 0.56, 0, w * 0.56];
      for (const wx of wheelXs) {
        const rx = wx + treadShift * 0.4;
        ctx.beginPath();
        ctx.arc(rx, 1.5, 1.12, 0, Math.PI * 2);
        ctx.fillStyle = p.gunLit;
        ctx.fill();
        ctx.strokeStyle = p.edge;
        ctx.lineWidth = 0.26;
        ctx.stroke();
        if (wheelAngle) {
          seg(ctx, rx - Math.cos(wheelAngle) * 0.75, 1.5 - Math.sin(wheelAngle) * 0.75, rx + Math.cos(wheelAngle) * 0.75, 1.5 + Math.sin(wheelAngle) * 0.75, p.steelHi, 0.34);
        }
        ctx.beginPath();
        ctx.arc(rx, 1.5, 0.42, 0, Math.PI * 2);
        ctx.fillStyle = p.gunDeep;
        ctx.fill();
      }
      // 履带顶部斜角挡泥装甲盖板
      plateGrad(ctx, [[-w - 0.4, -2.8], [w + 0.4, -2.8], [w + 1.6, -0.4], [-w - 1.6, -0.4]], cHi, cDark, p.edge, 0.38);
      if (front) seg(ctx, -w + 0.4, -2.4, w - 0.4, -2.4, p.bevelHi, 0.34);
    }

    if (plateCount >= 1) {
      // 【HWS 外甲套壳】锐利斜切反应侧裙（护住上半并保留下轮/浮空喷口机械辨识，利落精悍！）
      plateGrad(ctx, [[-w - 1.6, -3.5], [w + 1.6, -3.5], [w + 2.4, 0.6], [-w - 2.2, 0.6]], cHi, cDark, p.edge, 0.42);
      plateGrad(ctx, [[-w - 1.0, -3.0], [w + 1.0, -3.0], [w + 1.4, -0.9], [-w - 1.2, -0.9]], cHi, cMid, p.seam, 0.24);
      poly(ctx, [[-w + 0.4, -1.9], [w - 0.4, -1.9], [w - 0.2, -0.6], [-w + 0.2, -0.6]], front ? pal.lit : pal.mid);
      seg(ctx, 0, -3.3, 0.3, 0.4, p.seam, 0.3);
      if (hasPhase || plateCount >= 2) {
        seg(ctx, -w - 1.2, 0.3, w + 1.4, 0.3, p.cyan, 0.52);
      }
    }
    ctx.restore();
  };

  // ── 1. 远侧后舷双履带 + 车尾推进背包（反重力稳定翼 / 矢量加力舱 / 雷达） ──
  drawTrackPod(-13.8, -6.4, false, 7.6);
  drawTrackPod(12.2, -3.6, false, 7.6);
  drawE8PackLayer(ctx, mods.pack, p, pal, 0.0, 0.0, 'tower', flameBoost, phase);

  // ── 2. 低矮修长楔形主车体（宽而扁，长宽张力拉满，绝不臃肿！） ──
  plateGrad(
    ctx,
    [[-19.8, -9.4], [-11.4, -13.4], [14.4, -11.6], [23.0, -5.8], [21.8, -1.0], [13.2, 2.6], [-15.2, -0.4], [-20.6, -4.4]],
    p.hi,
    p.shade,
    p.edge,
    0.46,
  );
  // 车体受光上甲板平面
  plateGrad(ctx, [[-18.8, -9.2], [-11.0, -13.0], [13.8, -11.2], [20.8, -6.2], [-11.4, -8.4]], p.hi, p.topLit, p.seam, 0.28);
  // 车体侧面阵营战术长涂装条
  poly(ctx, [[-15.4, -6.4], [19.0, -4.0], [18.4, -2.4], [-14.8, -4.8]], pal.lit);
  // 车首聚变冷却进气口与核心蓝光条
  poly(ctx, [[13.8, -7.0], [19.8, -5.8], [19.4, -4.4], [13.4, -5.6]], p.gunDeep);
  seg(ctx, 14.2, -6.1, 19.0, -5.2, p.cyan, 0.65);

  // 车体侧腹中央嵌入式小型聚变炉核（裸机也自带科技辨识度）
  poly(ctx, [[-3.8, -8.6], [3.6, -8.2], [3.8, -5.4], [-3.6, -5.8]], p.gunDeep, p.edge, 0.3);
  ctx.beginPath();
  ctx.ellipse(0.0, -7.0, 2.2, 1.0, 0.05, 0, Math.PI * 2);
  ctx.fillStyle = p.cyan;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0.0, -7.0, 1.0, 0.45, 0.05, 0, Math.PI * 2);
  ctx.fillStyle = p.cyanCore;
  ctx.fill();

  if (plateCount >= 1) {
    // 【HWS 外甲套壳 · 1 档】尖锐破障楔形车首重甲 + 车首钢刃防撞铲！
    plateGrad(ctx, [[14.4, -8.0], [25.8, -4.6], [24.4, 0.8], [13.8, 2.6]], p.hi, p.shade, p.edge, 0.46);
    poly(ctx, [[16.2, -5.8], [24.0, -3.6], [23.6, -2.1], [15.8, -4.3]], pal.lit);
    seg(ctx, 15.0, -7.4, 25.0, -4.4, p.bevelHi, 0.42);
    poly(ctx, [[15.2, 1.8], [24.6, 0.2], [25.8, 2.4], [15.6, 3.6]], p.gunDark, p.edge, 0.38);
    if (hasPhase || plateCount >= 2) {
      seg(ctx, 24.6, -4.2, 23.6, 0.4, p.cyan, 0.72);
    }
  }

  // ── 3. 前排近侧双外探履带舱（前后之间清晰深影底盘空隙，经典天启黄金比例！） ──
  drawTrackPod(-12.2, 0.6, true, 8.2);
  drawTrackPod(11.6, 3.6, true, 8.2);

  // ── 4. 副武器挂点区分：护盾挂左前车首舷侧（不遮炮管！），副炮/导弹挂炮塔尾高置台！ ──
  const subMod = mods.sub[0];
  const subIsShield = subMod && (subMod.id === 'towershield' || subMod.id === 'lightshield');
  if (subIsShield) {
    ctx.save();
    ctx.translate(16.6, -8.2);
    drawE8SubModule(ctx, subMod, p, pal, 0.94);
    ctx.restore();
  }

  // ── 5. 低矮凶悍六边形双联主炮塔（压低重心，靠锐利棱面与平列双超长主炮撑起气场！） ──
  // 先画远侧第二主炮（高半格前探，与近侧主炮构成天启标志性并列超长双炮，支持错峰独立后坐！）
  if (mods.main.length >= 2) {
    ctx.save();
    ctx.translate(8.4 - recoilBack * 2.4, -18.2);
    drawE8MainWeapon(ctx, mods.main[1]!, p, pal, 1.12, 0.06);
    ctx.restore();
  }

  // 炮塔座圈暗影槽（清晰的底盘-炮塔分割负空间！）
  poly(ctx, [[-11.8, -11.4], [11.6, -10.8], [10.8, -9.2], [-11.0, -9.8]], p.gunDeep);

  // 主炮塔六边形锐利本体
  plateGrad(
    ctx,
    [[-13.4, -17.4], [-6.8, -21.4], [8.8, -20.8], [13.8, -15.6], [11.4, -10.4], [-11.8, -11.0]],
    p.hi,
    p.shade,
    p.edge,
    0.46,
  );
  plateGrad(ctx, [[-12.6, -17.0], [-6.4, -21.0], [8.2, -20.4], [11.8, -16.0], [-4.2, -16.4]], p.hi, p.topLit, p.seam, 0.28);
  poly(ctx, [[-11.4, -15.0], [11.4, -14.2], [10.8, -12.6], [-11.0, -13.4]], pal.lit);
  seg(ctx, -6.2, -20.8, 8.0, -20.2, p.bevelHi, 0.42);
  // 低矮凶悍火控全景光学窗 + 后置单根鞭状通信天线（非 V 角）
  poly(ctx, [[-1.4, -19.6], [6.6, -19.2], [6.0, -17.6], [-1.2, -18.0]], p.gunDeep);
  poly(ctx, [[-0.8, -19.2], [5.8, -18.9], [5.4, -18.1], [-0.6, -18.4]], p.cyan);
  seg(ctx, 0.2, -18.8, 4.6, -18.6, p.cyanCore, 0.36);
  seg(ctx, -6.2, -20.8, -7.2, -27.4, p.steelHi, 0.5);

  if (plateCount >= 1) {
    // 【HWS 外甲套壳 · 1 档】炮塔两侧加厚复合防爆颊甲
    plateGrad(ctx, [[-16.2, -18.0], [-9.0, -21.6], [-8.2, -12.4], [-15.2, -12.0]], p.hi, p.mid, p.edge, 0.44);
    poly(ctx, [[-14.8, -15.4], [-9.2, -15.6], [-9.0, -14.0], [-14.6, -13.8]], pal.lit);
    plateGrad(ctx, [[9.6, -21.0], [15.8, -17.4], [14.6, -11.8], [9.0, -12.4]], p.topLit, p.deep, p.edge, 0.42);
  }
  if (plateCount >= 2 || hasPhase) {
    // 【HWS 外甲套壳 · 2 档满甲】大斜角间隙相位翼盾 + 发光青蓝相位棱边 + 炮塔顶防爆眉檐！
    plateGrad(ctx, [[-19.2, -18.8], [-11.0, -22.6], [-9.8, -12.4], [-18.0, -11.8]], p.hi, p.shade, p.edge, 0.46);
    poly(ctx, [[-17.4, -16.2], [-11.4, -16.8], [-11.0, -15.0], [-17.2, -14.4]], pal.lit);
    seg(ctx, -18.4, -18.2, -17.4, -12.2, p.cyan, 0.72);

    plateGrad(ctx, [[10.8, -21.8], [18.4, -17.8], [17.0, -11.6], [9.8, -12.4]], p.topLit, p.deep, p.edge, 0.46);
    seg(ctx, 17.6, -17.4, 16.6, -12.0, p.cyan, 0.72);
  }

  // ── 6. 若副武器为武器类（微导弹巢 / 近防激光 / 缓速弹等）：固装于天启标志性炮塔尾高置副炮台！ ──
  if (subMod && !subIsShield) {
    ctx.save();
    ctx.translate(-11.4, -21.4);
    seg(ctx, 0.6, 2.2, 1.2, 4.4, p.gunDark, 1.45);
    drawE8SubModule(ctx, subMod, p, pal, 0.96);
    ctx.restore();
  }

  // ── 7. 近侧第一主武器（超长双轨电磁轨道主炮从主炮塔右前耳轴霸气前探！） ──
  if (mods.main.length > 0) {
    ctx.save();
    ctx.translate(6.2 - recoil * 2.8, -14.4);
    // 重型装甲炮盾耳轴座
    plateGrad(ctx, [[-4.4, -2.8], [2.8, -2.8], [3.2, 2.8], [-4.8, 2.8]], p.hi, p.shade, p.edge, 0.4);
    drawE8MainWeapon(ctx, mods.main[0]!, p, pal, 1.18, 0.11);
    ctx.restore();
  }

  // ── 8. 外加装备（炮塔顶轨道引导阵 / 翼侧重装无人机 / 炮塔尾护盾投影）与柔和反导穹顶前弧 ──
  drawE8DevicesLayer(
    ctx,
    mods.device,
    p,
    pal,
    [-1.4, -22.6],
    [-9.2, -22.8],
    [
      [-20.6, -26.8],
      [19.8, -27.4],
    ],
    phase,
  );
  drawE8SystemLayer(ctx, mods.system, p, 3.4, -12.0, 22.8);

  ctx.restore();
  ctx.restore();
}

/* ============================================================================
 * 二、「蜂群母体」Swarm（armor_swarm · 无足悬浮空中无人机母舰 / 移动要塞 MA）
 *
 * 彻底告别与「猎手」撞脸的人形双足素体！按「0 主炮 + 3 外加装备 + 空中悬浮母机」定位，
 * 打造 **无双腿、宽体悬浮推进裙底盘 + 双侧机库舱 + 高能聚变金蓝指挥涂装** 的空中移动母舰（MA）：
 * - ① 裸机：一眼即认的**无足悬浮蝠鲼指挥母舰核心**——宽体流线主舰桥、左右嵌入式六角无人机弹射舱、
 *   底盘标志性三联大口径聚变浮空主喷口（彻底无腿无手臂，与人形「猎手」0% 雷同！）；
 * - ② +HWS 外甲（巨翼机库罩 + 多瓣重装推进大裙甲！）：
 *   ① 两侧展开**巨型多面后掠装甲母舰翼罩（Wing-Binder Hangar）**，内嵌发光无人机滑轨；
 *   ② 底盘扣上**宏伟三瓣斜切重装悬浮推进大裙甲（Mobile Armor Hover-Skirt）**包裹主喷口；
 *   ③ 舰首加厚重装指挥防爆眉罩与聚变金饰棱！
 * - ③ +推进背包：舰背高耸双聚变矢量引擎舱 + 后掠长距指挥通信尾梁；
 * - ④ 满配（3×外加装备同屏共存）：3 架重装三角翼无人机宽阔 V 字护航 + 右肩顶轨道打击引导阵 + 左肩顶护盾投影仪 + 舰腹副武导弹/近防炮台！
 * ============================================================================ */
function paintE8Swarm(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const p = getE8Pal(opts.dim);
  const mods: SplitModules = splitFrameModules(opts);
  const { swing, recoil, phase, marchLean, flameBoost } = strideOf(opts);
  const hasPlate = mods.plate.length > 0;
  const floatY = -4.2 + Math.sin(phase) * 0.95;

  ctx.save();
  ctx.scale(opts.facing, 1);

  // 空中母舰宽大柔和投影 + 标志性多层聚变悬浮光环（随悬浮节拍柔和呼吸）
  const ringPulse = phase ? 0.94 + 0.08 * Math.sin(phase * 1.6) : 1;
  groundShadow(ctx, 0.2, 2.0, hasPlate ? 17.0 : 13.8, 5.2, true);
  const ringG = ctx.createRadialGradient(0.2, 2.2, 1.5, 0.2, 2.2, (hasPlate ? 13.2 : 9.8) * ringPulse);
  ringG.addColorStop(0, 'rgba(59, 240, 255, 0.36)');
  ringG.addColorStop(0.7, 'rgba(59, 240, 255, 0.14)');
  ringG.addColorStop(1, 'rgba(59, 240, 255, 0)');
  ctx.fillStyle = ringG;
  ctx.beginPath();
  ctx.ellipse(0.2, 2.2, (hasPlate ? 13.2 : 9.8) * ringPulse, (hasPlate ? 4.0 : 3.0) * ringPulse, 0.04, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = p.cyan;
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.ellipse(0.2, 2.2, (hasPlate ? 9.6 : 7.0) * ringPulse, (hasPlate ? 2.9 : 2.1) * ringPulse, 0.04, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.translate(0, floatY);
  if (marchLean) {
    ctx.translate(0, -12);
    ctx.rotate(marchLean * 0.85);
    ctx.translate(0, 12);
  }

  // ── 1. 背部聚变推进背包与指挥尾梁稳定器 ──
  drawE8PackLayer(ctx, mods.pack, p, pal, -1.8, -17.2, 'swarm', flameBoost, phase);

  // ── 2. 远侧右翼机库舱 / 【HWS 外甲】远侧巨型后掠装甲浮游翼罩 ──
  ctx.save();
  ctx.translate(6.6, -15.4);
  if (hasPlate) {
    // 【HWS 外甲套壳】远侧巨型后掠母舰装甲翼罩（Wing-Binder）
    plateGrad(
      ctx,
      [[-1.0, -5.2], [13.2, -9.2], [16.4, -1.8], [11.6, 5.4], [-0.4, 2.4]],
      p.topLit,
      p.deep,
      p.edge,
      0.44,
    );
    poly(ctx, [[2.2, -4.6], [11.4, -6.8], [12.4, -4.2], [2.8, -2.2]], pal.mid);
    seg(ctx, 2.2, -0.8, 14.4, -3.0, p.cyan, 0.62);
    seg(ctx, 1.4, -4.8, 12.6, -8.4, p.bevelHi, 0.38);
  } else {
    // 裸机精巧远侧机库弹射翼荚（横向飞翼母舰轮廓，绝非人形手臂！）
    plateGrad(ctx, [[-0.6, -3.2], [9.4, -4.4], [10.6, 0.6], [5.8, 2.6], [-0.6, 1.6]], p.lit, p.deep, p.edge, 0.38);
    poly(ctx, [[3.2, -1.8], [8.8, -2.4], [9.2, -0.4], [3.4, 0.2]], p.gunDeep);
    seg(ctx, 3.8, -1.0, 8.6, -1.4, p.cyan, 0.5);
  }
  ctx.restore();

  // ── 3. 底盘三联大口径聚变反重力主喷口群（无腿无足，纯正空中悬浮母舰底部结构！） ──
  const drawThrusterBell = (bx: number, by: number, rx: number, h: number): void => {
    poly(ctx, [[bx - rx, by], [bx + rx, by], [bx + rx * 1.18, by + h], [bx - rx * 1.18, by + h]], p.gunDark, p.edge, 0.36);
    poly(ctx, [[bx - rx * 0.85, by + h - 0.6], [bx + rx * 0.85, by + h - 0.6], [bx + rx * 0.5, by + h + 4.4 * flameBoost], [bx - rx * 0.5, by + h + 4.4 * flameBoost]], p.cyanSoft);
    seg(ctx, bx - rx * 0.85, by + h, bx + rx * 0.85, by + h, p.cyan, 0.9);
    seg(ctx, bx - rx * 0.5, by + h, bx + rx * 0.5, by + h, p.cyanCore, 0.36);
  };
  drawThrusterBell(-6.6, -7.8, 2.4, 3.2);
  drawThrusterBell(6.4, -7.8, 2.4, 3.2);
  drawThrusterBell(0.0, -6.8, 3.6, 3.8);

  // ── 4. 宽体流线蝠鲼式主舰体核心（无腰无腿！宽阔扁平流线母舰船身 + 标志性聚变金饰带！） ──
  // 下舰腹六边形聚变能源龙骨（带微倾悬浮稳流鳍）
  plateGrad(
    ctx,
    [[-11.8, -12.2], [11.8, -12.2], [10.4, -6.8], [5.8, -5.2], [-6.0, -5.2], [-10.8, -7.0]],
    p.mid,
    p.deep,
    p.edge,
    0.42,
  );
  // 下腹发光聚变能量汇聚环
  poly(ctx, [[-4.2, -9.8], [4.4, -9.8], [3.4, -6.8], [-3.2, -6.8]], p.gunDeep);
  ctx.beginPath();
  ctx.ellipse(0.1, -8.3, 2.6, 1.0, 0, 0, Math.PI * 2);
  ctx.fillStyle = p.cyan;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0.1, -8.3, 1.15, 0.45, 0, 0, Math.PI * 2);
  ctx.fillStyle = p.cyanCore;
  ctx.fill();

  // 主宽体蝠鲼装甲母舰甲板（水平舒展，与细长垂直的「猎手」截然相反！）
  plateGrad(
    ctx,
    [[-12.8, -16.8], [-6.6, -20.6], [7.2, -20.4], [13.6, -15.8], [11.8, -11.4], [-11.8, -11.4]],
    p.hi,
    p.shade,
    p.edge,
    0.46,
  );
  plateGrad(ctx, [[-12.0, -16.4], [-6.2, -20.2], [6.8, -20.0], [11.8, -16.2], [-4.2, -16.0]], p.hi, p.topLit, p.seam, 0.28);
  // 阵营涂装长带 + 聚变金色母舰指挥纹（一眼区分指挥母舰身份！）
  poly(ctx, [[-11.4, -14.8], [12.0, -14.4], [11.4, -12.8], [-11.0, -13.2]], pal.lit);
  seg(ctx, -6.0, -20.0, 6.4, -19.8, p.goldLit, 0.65);

  // ── 5. 【HWS 外甲套壳】① 宽大三瓣斜切重装悬浮推进大裙甲（Mobile Armor Skirt！）+ 前探防爆重舰首 ──
  if (hasPlate) {
    // 前探厚重母舰装甲护胸/破风舰首
    plateGrad(
      ctx,
      [[-13.4, -17.2], [-7.2, -21.6], [8.0, -21.2], [15.4, -15.4], [13.4, -10.8], [-12.8, -10.8]],
      p.hi,
      p.shade,
      p.edge,
      0.46,
    );
    poly(ctx, [[-12.0, -15.2], [13.8, -14.6], [13.2, -12.8], [-11.6, -13.4]], pal.lit);
    seg(ctx, -6.8, -21.0, 7.6, -20.6, p.goldLit, 0.72);
    // 标志性三瓣外扩重装推进大裙甲（类夜莺/移动要塞宏伟钟形裙摆，露出底部发光推进光环！）
    plateGrad(ctx, [[-15.8, -12.0], [-5.2, -12.4], [-4.4, -3.4], [-13.8, -5.0], [-17.0, -8.8]], p.hi, p.shade, p.edge, 0.44);
    plateGrad(ctx, [[-4.6, -12.4], [5.2, -12.4], [4.6, -2.6], [-4.0, -2.6]], p.hi, p.mid, p.edge, 0.44);
    plateGrad(ctx, [[5.8, -12.2], [15.0, -11.4], [16.0, -8.2], [13.6, -4.8], [5.2, -3.6]], p.mid, p.deep, p.edge, 0.42);
    // 裙甲阵列阵营徽带 + 底部发光推进蓝棱
    poly(ctx, [[-14.2, -9.2], [-6.0, -9.6], [-5.8, -8.0], [-14.4, -7.6]], pal.lit);
    poly(ctx, [[-3.4, -9.6], [4.0, -9.6], [3.8, -8.0], [-3.2, -8.0]], p.gunDeep);
    seg(ctx, -2.6, -8.8, 3.2, -8.8, p.cyan, 0.85);
    seg(ctx, -14.2, -5.2, -5.0, -4.0, p.cyan, 0.56);
    seg(ctx, 5.8, -4.2, 13.4, -5.2, p.cyan, 0.52);
  }

  // 舰腹右前副武器吊舱挂点 (`sub[0]`)（置于裙甲前外侧，无论裸机还是满甲都 100% 清晰可见！）
  if (mods.sub.length > 0) {
    ctx.save();
    ctx.translate(hasPlate ? 11.4 : 8.6, hasPlate ? -7.2 : -8.8);
    drawE8SubModule(ctx, mods.sub[0]!, p, pal, 0.94);
    ctx.restore();
  }

  // ── 6. 嵌舰式低矮宽幅全息指挥舰桥（绝无高达头！纯正航母指挥塔盖！） ──
  plateGrad(
    ctx,
    [[-6.2, -20.6], [-3.4, -24.4], [4.2, -24.0], [8.0, -20.2], [5.4, -18.2], [-5.2, -18.4]],
    p.hi,
    p.shade,
    p.edge,
    0.42,
  );
  // 宽幅弧形青蓝指挥全景舰桥视窗
  poly(ctx, [[-1.6, -22.2], [6.8, -21.4], [6.2, -19.6], [-1.4, -20.2]], p.gunDeep);
  poly(ctx, [[-1.0, -21.7], [6.2, -21.0], [5.7, -20.1], [-0.8, -20.7]], p.cyan);
  seg(ctx, -0.2, -21.2, 5.0, -20.7, p.cyanCore, 0.42);
  // 舰桥后掠水平通信稳流翼（贴舰背水平延展，绝非 V 角）
  plateGrad(ctx, [[-5.4, -23.0], [-10.2, -24.6], [-8.8, -21.2], [-4.2, -21.0]], p.topLit, p.shade, p.edge, 0.34);
  seg(ctx, -9.4, -24.0, -5.2, -22.6, p.goldLit, 0.48);

  // ── 7. 近侧左翼机库弹射舱 / 【HWS 外甲】标志性巨型左后掠装甲母舰翼罩（Wing-Binder！） ──
  ctx.save();
  ctx.translate(-7.2, -15.6);
  ctx.rotate(-recoil * 0.1 + Math.sin(swing) * 0.04);
  if (hasPlate) {
    // 【HWS 外甲套壳】近侧巨型多面后掠装甲母舰翼罩（母舰核心视觉标志，翼展霸气宏伟！）
    plateGrad(
      ctx,
      [[-18.6, -9.4], [-2.0, -5.4], [2.4, -3.6], [2.8, 2.8], [-12.8, 5.8], [-19.8, -1.6]],
      p.hi,
      p.shade,
      p.edge,
      0.46,
    );
    plateGrad(ctx, [[-17.6, -8.8], [-2.2, -5.0], [-1.8, -0.2], [-18.2, -2.0]], p.hi, p.topLit, p.seam, 0.28);
    poly(ctx, [[-14.8, -6.2], [-3.6, -3.4], [-3.2, -0.8], [-14.4, -3.2]], pal.lit);
    seg(ctx, -17.6, -8.6, -2.4, -5.0, p.goldLit, 0.56);
    // 翼罩内部嵌入式无人机发射弹射滑轨（高亮青蓝槽！）
    poly(ctx, [[-16.4, -1.2], [-4.0, 1.0], [-4.4, 2.8], [-15.8, 0.8]], p.gunDeep);
    seg(ctx, -15.4, -0.2, -4.8, 1.8, p.cyan, 0.72);
  } else {
    // 裸机精巧左翼六角无人机弹射机库舱（横展双翼机库，裸机一眼就知是空中母舰！）
    plateGrad(ctx, [[-12.4, -4.6], [-0.4, -3.4], [1.4, 1.4], [-8.8, 3.0], [-13.2, -0.4]], p.hi, p.shade, p.edge, 0.42);
    poly(ctx, [[-10.4, -2.6], [-2.6, -1.8], [-2.4, -0.4], [-10.2, -1.2]], pal.lit);
    poly(ctx, [[-11.2, -0.2], [-3.2, 0.4], [-3.6, 1.8], [-10.6, 1.4]], p.gunDeep);
    seg(ctx, -10.4, 0.6, -3.8, 1.1, p.cyan, 0.55);
  }
  ctx.restore();

  // ── 8. 最多 3 件外加装备同屏共存（3 架重装蜂群机 V 字编队 + 右肩顶轨道引导 + 左肩顶护盾投影！） ──
  drawE8DevicesLayer(
    ctx,
    mods.device,
    p,
    pal,
    [8.2, -26.4],
    [-8.8, -26.0],
    [
      [-21.8, -26.8],
      [19.8, -27.0],
      [0.0, -32.2],
    ],
    phase,
  );
  drawE8SystemLayer(ctx, mods.system, p, 0, -13.0, 16.6);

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
  const { swing, recoil, windup, phase, marchLean, flameBoost } = strideOf(opts);
  const hasPlate = mods.plate.length > 0;
  const floatY = -3.2 + Math.sin(phase) * 0.85;

  ctx.save();
  ctx.scale(opts.facing, 1);

  groundShadow(ctx, 0.0, 1.2, hasPlate ? 12.2 : 10.0, 3.6, true);
  ctx.fillStyle = p.cyanSoft;
  ctx.beginPath();
  ctx.ellipse(-0.4, 1.4, 6.0 * (phase ? 0.94 + 0.08 * Math.sin(phase * 2.2) : 1), 1.6, 0.04, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(0, floatY);
  if (marchLean) {
    ctx.translate(0, -12);
    ctx.rotate(marchLean * 1.4);
    ctx.translate(0, 12);
  }

  // ── 1. 背部超音速双掠等离子三角飞翼 ──
  drawE8PackLayer(ctx, mods.pack, p, pal, -2.0, -19.6, 'hunter', flameBoost, phase);

  // ── 2. 远侧高速悬浮腿（隐身黑钛双色反差 + 挺拔外展 A 字站姿，零 X 腿！） ──
  ctx.save();
  ctx.translate(-swing * 0.9, 0);
  plateGrad(ctx, [[1.4, -12.8], [4.6, -12.6], [7.2, -7.2], [4.0, -7.4]], p.gunLit, p.gunDeep, p.edge, 0.36);
  jointDisc(ctx, 5.6, -7.3, 1.15, p, true);
  plateGrad(ctx, [[4.2, -7.2], [7.0, -7.0], [8.8, -1.2], [5.8, -1.4]], p.shade, p.gunDeep, p.edge, 0.36);
  if (hasPlate) {
    // 【HWS 外甲套壳】远侧锐角破风膝刃 + 流线推进护胫
    plateGrad(ctx, [[4.0, -10.2], [8.8, -8.8], [8.0, -5.2], [3.8, -6.6]], p.topLit, p.shade, p.edge, 0.38);
    plateGrad(ctx, [[5.4, -6.4], [8.8, -5.4], [10.4, -0.8], [6.6, -1.2]], p.lit, p.shade, p.edge, 0.38);
  }
  // 尖锐隐身战靴后跟推进刃
  poly(ctx, [[4.8, -1.6], [10.6, -1.0], [11.6, 0.4], [4.4, 0.2]], p.gunDeep, p.edge, 0.34);
  seg(ctx, 5.8, 0.4, 9.8, 0.6, p.cyan, 0.48);
  ctx.restore();

  // ── 3. 远侧左臂（外展留负空间）+ 双层刃翼肩罩 + 第一副武器 (`sub[0]`) ──
  ctx.save();
  ctx.translate(4.8, -20.2);
  plateGrad(ctx, [[-1.0, -2.0], [2.6, -1.8], [3.2, 1.2], [-0.8, 1.0]], p.gunLit, p.gunDeep, p.edge, 0.36);
  if (hasPlate) {
    // 【HWS 外甲套壳】远侧大展角超音速双层刃翼肩罩！
    plateGrad(ctx, [[-1.2, -3.6], [7.4, -5.4], [6.4, 0.2], [-0.8, 1.6]], p.topLit, p.shade, p.edge, 0.4);
    poly(ctx, [[1.4, -3.2], [5.2, -4.0], [4.8, -2.0], [1.2, -1.4]], pal.lit);
    seg(ctx, -0.6, -3.4, 6.8, -5.0, p.bevelHi, 0.36);
  }
  poly(ctx, [[0.8, 1.0], [2.8, 1.2], [4.4, 5.4], [2.2, 5.4]], p.gunDark, p.edge, 0.32);
  jointDisc(ctx, 3.4, 5.2, 0.92, p);
  plateGrad(ctx, [[2.2, 4.8], [5.0, 5.0], [5.8, 9.0], [3.2, 8.8]], p.mid, p.gunDeep, p.edge, 0.36);
  if (mods.sub.length > 0) {
    ctx.save();
    ctx.translate(4.8, 6.2);
    drawE8SubModule(ctx, mods.sub[0]!, p, pal, 0.94);
    ctx.restore();
  } else {
    poly(ctx, [[3.4, 8.6], [5.6, 8.8], [5.2, 10.4], [3.2, 10.2]], p.gunDark, p.edge, 0.32);
  }
  ctx.restore();

  // ── 4. 纤细碳钢收腰 + 立体骨盆 + 隐身黑钛双色流线主胸 ──
  poly(ctx, [[-2.2, -16.8], [2.6, -16.8], [2.0, -13.2], [-1.8, -13.2]], p.gunDeep, p.edge, 0.34);
  seg(ctx, -1.1, -16.4, -0.8, -13.6, p.cyan, 0.42);
  seg(ctx, 1.2, -16.4, 0.9, -13.6, p.cyan, 0.42);
  plateGrad(ctx, [[-3.2, -14.0], [3.6, -14.0], [2.6, -10.4], [-2.2, -10.4]], p.gunLit, p.gunDeep, p.edge, 0.36);
  poly(ctx, [[-0.6, -14.0], [1.4, -14.0], [1.0, -10.2], [-0.4, -10.2]], p.mid, p.seam, 0.24);

  // 裸机雕塑流线胸甲（曜石黑灰特种隐身涂装，与珠光钛白「蜂群母体」色温反差极强！）
  plateGrad(ctx, [[-4.8, -21.4], [4.4, -21.4], [5.4, -17.8], [2.8, -15.6], [-2.8, -15.6], [-5.0, -18.2]], p.mid, p.gunDeep, p.edge, 0.4);
  plateGrad(ctx, [[-4.4, -21.0], [0.8, -21.0], [0.6, -16.2], [-4.2, -17.6]], p.lit, p.shade, p.seam, 0.24);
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

  // ── 5. 隐身战机锐角截击头盔（曜石黑灰隐身盔 + 双侧后掠碳纤颊翼 · 绝无 V 角！） ──
  poly(ctx, [[-1.6, -22.8], [1.8, -22.8], [2.2, -21.2], [-2.0, -21.2]], p.gunDeep, p.edge, 0.32);
  plateGrad(
    ctx,
    [[-3.2, -24.4], [-1.4, -27.4], [2.2, -27.0], [4.2, -24.2], [2.8, -22.2], [-2.0, -22.4]],
    p.lit,
    p.gunDeep,
    p.edge,
    0.38,
  );
  // 贴耳后掠碳纤进气颊鳍（向后贴头平掠，绝不是高达额头 V 天线）
  poly(ctx, [[-2.4, -26.0], [-5.4, -27.2], [-4.4, -24.8], [-2.0, -24.8]], p.gunDark, p.edge, 0.28);
  // 锐利隐身战机光电窄缝
  poly(ctx, [[0.0, -24.9], [4.0, -24.4], [3.5, -23.1], [0.2, -23.5]], p.gunDeep);
  poly(ctx, [[0.4, -24.5], [3.5, -24.1], [3.2, -23.4], [0.5, -23.7]], p.cyan);
  seg(ctx, 1.0, -24.1, 2.8, -23.9, p.cyanCore, 0.38);

  // ── 6. 近侧高速悬浮腿（黑钛特战素体 + 挺拔外展 A 字站姿 + HWS 银白刃甲套壳反差！） ──
  ctx.save();
  ctx.translate(swing * 0.9, 0);
  plateGrad(ctx, [[-4.4, -12.8], [-1.0, -12.6], [-3.4, -7.2], [-6.8, -7.4]], p.gunLit, p.gunDeep, p.edge, 0.38);
  seg(ctx, -4.4, -12.2, -6.0, -7.8, p.steelHi, 0.32);
  jointDisc(ctx, -5.2, -7.2, 1.3, p, true);
  plateGrad(ctx, [[-6.8, -7.0], [-3.6, -6.8], [-4.8, -1.2], [-8.0, -1.4]], p.mid, p.gunDeep, p.edge, 0.38);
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

  // ── 8. 近侧右臂（外展留负空间 · 裸机黑钛特战配色）+ 双层刃翼大肩罩 + 主武器 (`plasmaedge` / `laserarray`) ──
  ctx.save();
  ctx.translate(-5.4, -20.2);
  const hasPlasmaEdge = mods.main[0]?.id === 'plasmaedge';
  ctx.rotate(hasPlasmaEdge ? -windup * 0.48 + recoil * 0.65 : -recoil * 0.28 + windup * 0.16);
  plateGrad(ctx, [[-3.2, -2.0], [1.6, -2.2], [2.0, 1.4], [-3.4, 1.2]], p.gunLit, p.gunDeep, p.edge, 0.38);
  if (hasPlate) {
    // 【HWS 外甲套壳】④ 近侧超音速大展角双层刃翼重肩罩！
    plateGrad(ctx, [[-8.6, -5.6], [2.4, -3.6], [2.8, 1.8], [-5.8, 2.4]], p.hi, p.shade, p.edge, 0.44);
    poly(ctx, [[-6.0, -3.8], [-1.2, -2.8], [-0.6, 1.0], [-4.6, 1.4]], pal.lit);
    seg(ctx, -8.0, -5.2, 1.8, -3.4, p.bevelHi, 0.42);
    seg(ctx, -7.2, -1.6, -4.6, 1.6, p.cyan, 0.46);
  }
  poly(ctx, [[-3.6, 1.2], [-1.0, 1.2], [-0.4, 5.4], [-3.0, 5.4]], p.gunDark, p.edge, 0.34);
  jointDisc(ctx, -1.7, 5.2, 1.0, p);
  plateGrad(ctx, [[-3.2, 5.0], [-0.2, 4.8], [1.8, 8.8], [-1.2, 9.2]], hasPlate ? p.hi : p.mid, hasPlate ? p.shade : p.gunDeep, p.edge, 0.38);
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
  armor_tower: { paint: paintE8Tower, ringRx: 25.0, ringRy: 10.4, barY: 9.2, hitTop: 34 },
  armor_swarm: { paint: paintE8Swarm, ringRx: 15.2, ringRy: 6.2, barY: 6.4, hitTop: 33 },
  armor_hunter: { paint: paintE8Hunter, ringRx: 13.4, ringRy: 5.6, barY: 6.0, hitTop: 32 },
};
