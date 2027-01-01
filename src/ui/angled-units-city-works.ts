/**
 * 城郭与物料扩展（`city-works`）还在的 5 个单位的斜俯视 3D 微缩沙盘美术。
 *
 * 2027-01-01 F 步：粮仓 / 砖窑 / 水泥厂 / 建材基地 4 座已删（旧粮材清理），只剩：
 * - 采矿场 `quarry`（E1，借旧采石场美术）
 * - 4 支经济/勤务单位：税官（E1）、采矿工（E3）、矿队（E4）、采矿公司（E5）
 *
 * 严格遵循微缩战棋美术规范：西北受光 / 东南背光、克制 0.6px 暗边、支持行军步态与战斗关节。
 */
import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import { poly, strokeSeg, type Era1UnitSpec } from './angled-units-era1.ts';
import { walkingLegs } from './march.ts';

const CW = {
  woodLit: '#b68a56',
  woodMid: '#8a6238',
  woodShade: '#5c3f22',
  thatchLit: '#d8be7c',
  thatchMid: '#b59754',
  thatchShade: '#846b37',
  stoneLit: '#b8b2a6',
  stoneMid: '#8c867a',
  stoneShade: '#5d5950',
  brickLit: '#b86248',
  brickMid: '#8e4430',
  brickShade: '#5f2a1d',
  steelLit: '#9aa4b0',
  steelMid: '#68737f',
  steelShade: '#3d454e',
  concreteLit: '#ccc8be',
  concreteMid: '#a5a095',
  concreteShade: '#767168',
  skinLit: '#e3be9a',
  skinShade: '#b88c68',
  gold: '#e0b44c',
  edge: 'rgba(26, 21, 16, 0.82)',
  shadow: 'rgba(22, 18, 12, 0.34)',
} as const;

function groundShadow(ctx: CanvasRenderingContext2D, rx: number, ry: number): void {
  ctx.fillStyle = CW.shadow;
  ctx.beginPath();
  ctx.ellipse(0.8, 0.8, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** 采石场（E2）：阶梯石岩采面 + 木制吊架起重臂与方石块 */
function paintQuarry(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const C = CW;
  ctx.save();
  ctx.scale(opts.facing, 1);
  groundShadow(ctx, 11.0, 4.4);

  // 阶梯岩壁
  poly(ctx, [[-9.6, 0.2], [-8.8, -9.2], [-3.2, -14.8], [2.4, -12.2], [5.8, -5.6], [8.8, 0.2]], C.stoneShade, C.edge, 0.55);
  poly(ctx, [[-9.6, 0.2], [-8.8, -9.2], [-3.2, -14.8], [-1.0, -8.4], [-2.2, 0.2]], C.stoneLit, C.edge, 0.5);
  // 切割好的方石垛
  poly(ctx, [[1.8, -0.2], [7.6, -0.2], [7.6, -4.6], [1.8, -4.6]], C.stoneLit, C.edge, 0.5);
  poly(ctx, [[5.2, -0.2], [8.4, -1.4], [8.4, -5.4], [5.2, -4.6]], C.stoneShade, C.edge, 0.5);
  // 木制三角起重吊架
  strokeSeg(ctx, -1.2, -2.0, 1.8, -19.4, C.woodLit, 1.25);
  strokeSeg(ctx, -4.8, -3.2, 1.8, -19.4, C.woodShade, 1.0);
  strokeSeg(ctx, 1.8, -19.4, 7.6, -16.8, C.woodLit, 1.0);
  strokeSeg(ctx, 7.2, -16.8, 7.2, -9.6, '#d4c8a8', 0.55);
  poly(ctx, [[5.6, -9.6], [8.8, -9.6], [8.8, -6.8], [5.6, -6.8]], C.stoneMid, C.edge, 0.45);
  // 阵营三角旗
  poly(ctx, [[1.8, -19.4], [-2.4, -18.2], [1.6, -16.8]], pal.lit, C.edge, 0.45);
  ctx.restore();
}

/** 税官（E1 经济近战）：古典长袍官帽、捧竹简账册与腰悬铜钱袋，战斗时挥动木杖 */
function paintTaxCollector(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const C = CW;
  const step = opts.march?.front;
  const pose = opts.pose?.joints;
  const strike = pose?.front.strike ?? 0;

  ctx.save();
  ctx.scale(opts.facing, 1);
  groundShadow(ctx, 6.2, 2.4);

  // 双腿步态
  if (step) {
    walkingLegs(ctx, step, C.edge, C.woodMid, C.woodShade, '#3c2a19', 7.4);
  } else {
    poly(ctx, [[-1.8, -7.4], [-0.4, -7.4], [-0.6, 0.0], [-2.1, 0.0]], C.woodShade, C.edge, 0.45);
    poly(ctx, [[0.2, -7.4], [1.8, -7.4], [2.0, 0.0], [0.4, 0.0]], C.woodMid, C.edge, 0.45);
  }

  // 官袍躯干
  poly(ctx, [[-3.4, -17.2], [3.0, -17.2], [4.0, -6.4], [-4.2, -6.4]], pal.mid, C.edge, 0.55);
  poly(ctx, [[-3.4, -17.2], [0.2, -17.2], [0.0, -6.4], [-4.2, -6.4]], pal.lit);
  // 腰带与金黄钱袋
  poly(ctx, [[-3.8, -11.4], [3.6, -11.4], [3.7, -9.8], [-3.9, -9.8]], C.woodShade, C.edge, 0.45);
  ctx.fillStyle = C.gold;
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.arc(-2.6, -8.8, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 头与青铜官冠
  ctx.fillStyle = C.skinLit;
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.arc(0.0, -19.6, 2.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  poly(ctx, [[-2.6, -21.0], [2.6, -21.0], [1.8, -24.2], [-1.8, -24.2]], pal.shade, C.edge, 0.5);
  poly(ctx, [[-3.4, -21.2], [3.4, -21.2], [3.0, -22.2], [-3.0, -22.2]], C.gold, C.edge, 0.4);

  // 手持竹简与戒尺短杖（出招前挥）
  ctx.save();
  ctx.translate(2.4, -13.8);
  ctx.rotate(-0.2 + strike * 1.15);
  strokeSeg(ctx, 0, 1.2, 5.2, -5.6, C.woodLit, 1.15);
  poly(ctx, [[-1.6, 0.2], [1.4, -0.4], [1.8, 2.8], [-1.2, 3.2]], C.thatchLit, C.edge, 0.45);
  ctx.restore();
  ctx.restore();
}

/** 采石工（E3 经济近战）：健硕石匠、粗布围裙、扛重型铁十字镐 */
function paintQuarrier(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const C = CW;
  const step = opts.march?.front;
  const strike = opts.pose?.joints?.front.strike ?? 0;

  ctx.save();
  ctx.scale(opts.facing, 1);
  groundShadow(ctx, 6.8, 2.6);

  if (step) {
    walkingLegs(ctx, step, C.edge, '#61584d', '#4a433b', '#383028', 8.0);
  } else {
    poly(ctx, [[-2.0, -8.2], [-0.4, -8.2], [-0.6, 0.0], [-2.2, 0.0]], '#4a433b', C.edge, 0.45);
    poly(ctx, [[0.4, -8.2], [2.2, -8.2], [2.4, 0.0], [0.6, 0.0]], '#61584d', C.edge, 0.45);
  }

  // 上身与阵营工装围裙
  poly(ctx, [[-3.6, -17.4], [3.4, -17.4], [3.2, -8.0], [-3.4, -8.0]], pal.mid, C.edge, 0.55);
  poly(ctx, [[-3.6, -17.4], [0.2, -17.4], [0.0, -8.0], [-3.4, -8.0]], pal.lit);
  poly(ctx, [[-2.2, -14.2], [2.4, -14.2], [2.8, -7.2], [-2.6, -7.2]], C.woodMid, C.edge, 0.45);

  // 头部与包头布巾
  ctx.fillStyle = C.skinLit;
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.arc(0.2, -19.8, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  poly(ctx, [[-2.5, -20.8], [2.6, -20.8], [2.2, -22.6], [-2.2, -22.6]], pal.shade, C.edge, 0.45);

  // 挥舞重型十字矿镐
  ctx.save();
  ctx.translate(2.2, -14.6);
  ctx.rotate(-0.45 + strike * 1.45);
  strokeSeg(ctx, -1.6, 2.2, 6.4, -8.4, C.woodLit, 1.25);
  ctx.strokeStyle = C.steelLit;
  ctx.lineWidth = 1.65;
  ctx.beginPath();
  ctx.moveTo(2.8, -9.8);
  ctx.quadraticCurveTo(6.6, -8.6, 9.4, -5.2);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

/** 矿队（E4 经济近战）：工业时代矿工安全帽头灯 + 满载矿石的铁轨矿车 */
function paintMinecrew(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const C = CW;
  const step = opts.march?.front;
  const strike = opts.pose?.joints?.front.strike ?? 0;

  ctx.save();
  ctx.scale(opts.facing, 1);
  groundShadow(ctx, 8.8, 3.2);

  // 左侧推车矿工
  if (step) {
    ctx.save();
    ctx.translate(-4.4, 0);
    walkingLegs(ctx, step, C.edge, '#525b68', '#3b424c', '#262b33', 7.6);
    ctx.restore();
  } else {
    poly(ctx, [[-6.0, -7.8], [-4.6, -7.8], [-4.8, 0.0], [-6.2, 0.0]], '#3b424c', C.edge, 0.45);
    poly(ctx, [[-4.0, -7.8], [-2.6, -7.8], [-2.4, 0.0], [-3.8, 0.0]], '#525b68', C.edge, 0.45);
  }
  poly(ctx, [[-6.6, -15.8], [-2.2, -15.8], [-2.0, -7.8], [-6.4, -7.8]], pal.mid, C.edge, 0.5);
  ctx.fillStyle = C.skinLit;
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.arc(-4.2, -17.8, 2.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 矿工硬帽与黄头灯
  poly(ctx, [[-6.4, -18.8], [-1.8, -18.8], [-2.6, -20.6], [-5.8, -20.6]], '#eab308', C.edge, 0.45);
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(-2.0, -19.6, 0.75, 0, Math.PI * 2);
  ctx.fill();

  // 右侧重铁矿车与矿石堆（出招前冲撞击）
  ctx.save();
  ctx.translate(strike * 2.4, 0);
  poly(ctx, [[-1.0, -9.8], [7.8, -9.8], [6.6, -3.2], [0.2, -3.2]], C.steelShade, C.edge, 0.55);
  poly(ctx, [[-1.0, -9.8], [3.6, -9.8], [3.4, -3.2], [0.2, -3.2]], C.steelLit);
  // 满载石矿
  poly(ctx, [[0.0, -9.8], [2.0, -12.6], [4.6, -12.0], [6.8, -9.8]], C.stoneLit, C.edge, 0.5);
  // 双铁轮
  for (const wx of [1.2, 5.6]) {
    ctx.fillStyle = '#1f2328';
    ctx.strokeStyle = C.edge;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.arc(wx, -1.8, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}

/** 建材公司（E5 经济近战）：现代重型黄黑工程翻斗卡车，车斗装载预制钢筋混凝土构件 */
function paintMaterialsCompany(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const C = CW;
  const strike = opts.pose?.joints?.front.strike ?? 0;

  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.translate(strike * 2.2, 0);
  groundShadow(ctx, 10.2, 3.5);

  // 车厢底座与货斗
  poly(ctx, [[-8.6, -3.2], [8.8, -3.2], [8.8, -5.8], [-8.6, -5.8]], C.steelShade, C.edge, 0.55);
  // 黄色重型工程翻斗 + 预制水泥板
  poly(ctx, [[-8.4, -5.8], [2.4, -5.8], [2.4, -12.2], [-7.4, -12.2]], '#d97706', C.edge, 0.55);
  poly(ctx, [[-7.4, -12.2], [-2.2, -12.2], [-2.2, -5.8], [-8.4, -5.8]], '#f59e0b');
  poly(ctx, [[-6.8, -12.2], [1.6, -12.2], [0.8, -14.8], [-6.0, -14.8]], C.concreteLit, C.edge, 0.5);

  // 现代卡车驾驶室（阵营涂装）
  poly(ctx, [[2.8, -5.8], [8.6, -5.8], [7.8, -12.6], [3.0, -12.6]], pal.mid, C.edge, 0.55);
  poly(ctx, [[3.0, -12.6], [5.8, -12.6], [5.8, -5.8], [2.8, -5.8]], pal.lit);
  poly(ctx, [[5.2, -11.6], [7.8, -11.6], [8.2, -8.8], [5.2, -8.8]], '#1e3a5f', C.edge, 0.45);

  // 三组重型轮胎
  for (const wx of [-5.8, -0.6, 5.8]) {
    ctx.fillStyle = '#1c2026';
    ctx.strokeStyle = C.edge;
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.arc(wx, -2.0, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = C.steelLit;
    ctx.beginPath();
    ctx.arc(wx, -2.0, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export const CITY_WORKS_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  quarry: { paint: paintQuarry, ringRx: 11.6, ringRy: 4.9, hitTop: 22 },
  tax_collector: { paint: paintTaxCollector, ringRx: 9.8, ringRy: 4.2, hitTop: 25 },
  quarrier: { paint: paintQuarrier, ringRx: 10.0, ringRy: 4.3, hitTop: 24 },
  minecrew: { paint: paintMinecrew, ringRx: 11.0, ringRy: 4.6, hitTop: 22 },
  materials: { paint: paintMaterialsCompany, ringRx: 11.6, ringRy: 4.8, hitTop: 18 },
};
