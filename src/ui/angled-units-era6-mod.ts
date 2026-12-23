/**
 * 时代军备（era-arms）· 时代 6（信息化时代）扩展兵种斜俯视 3D 微缩绘制（步战 / 特战 / 保障 / 工事篇，8 个）
 * 与整代 15 个单位的注册表 `ERA6_MOD_UNIT_SPECS`。
 *
 * 与 E6 本体 `angled-units-era6.ts` 保持同一洁净银白 / 蔚蓝玻璃 / 哑光复合甲 / 雷达青光材质语言，不改动本体任何像素。
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import { reactRank } from './combat-reaction.ts';
import { walkingLegs, type Step } from './march.ts';
import { breathe, flutter, settle } from './idle.ts';
import { trainGun, wheelMark } from './combat-steam.ts';
import { headlight, tread } from './combat-modern.ts';
import { beaconPulse } from './combat-info.ts';
import {
  e6Poly,
  e6Seg,
  e6Shadow,
  getEra6ModMat,
  paintCntDestroyer,
  paintCntHeli,
  paintCntMbt,
  paintCntMlrs,
  paintCntSam,
  paintCntSph,
  paintCntUav,
  type Era6ModMat,
} from './angled-units-era6-mod-a.ts';

/** 现代战术单兵辅助（用于机械化步兵下车士兵、反坦克导弹手、工程兵团指挥员） */
function drawModernSoldier(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: Era6ModMat,
  kneel: boolean,
  darkSpec = false,
  withRifle = true,
  opts?: AngledUnitPaintOpts,
  step?: Step,
  back = false,
): void {
  const cLit = darkSpec ? m.specLit : m.armorLit;
  const cMid = darkSpec ? m.specMid : m.armorMid;
  const cShade = darkSpec ? m.specDark : m.armorShade;

  if (step?.weight) {
    walkingLegs(ctx, step, m.edge, cMid, cShade, m.gunDark, 7);
  } else if (kneel) {
    e6Poly(ctx, [[-2.0, -5.4], [-0.4, -5.4], [-1.8, -1.8], [-3.4, -2.0]], cShade, m.edge, 0.48);
    e6Poly(ctx, [[0.1, -5.2], [2.0, -5.0], [2.8, -1.8], [1.0, -2.0]], cMid, m.edge, 0.48);
    e6Poly(ctx, [[1.0, -2.0], [2.8, -1.8], [3.2, 0.6], [1.2, 0.6]], m.gunDark);
  } else {
    e6Poly(ctx, [[-1.8, -7.4], [-0.4, -7.4], [-2.0, -2.2], [-3.2, -2.4]], cShade, m.edge, 0.48);
    e6Poly(ctx, [[-3.2, -2.4], [-2.0, -2.2], [-2.2, 0.4], [-3.5, 0.3]], m.gunDark);
    e6Poly(ctx, [[0.0, -7.2], [1.8, -7.2], [2.2, -2.0], [0.8, -2.2]], cMid, m.edge, 0.48);
    e6Poly(ctx, [[0.8, -2.2], [2.2, -2.0], [2.6, 0.6], [0.9, 0.6]], m.gunDark);
  }

  const yDrop = kneel && !step?.weight ? 1.6 : 0;
  const lean = kneel ? 0.9 : 0.45;
  ctx.save();
  ctx.translate(0, yDrop);
  breathe(ctx, opts?.idle, back);

  // 现代防弹战术背心 + 阵营肩袖标识
  e6Poly(ctx, [[-2.5 + lean, -14.8], [2.4 + lean, -14.6], [2.5, -7.0], [-2.5, -7.2]], cMid, m.edge, 0.56);
  e6Poly(ctx, [[-2.3 + lean, -14.6], [0.3 + lean, -14.5], [0.1, -7.2], [-2.3, -7.3]], cLit);
  e6Poly(ctx, [[-2.5 + lean, -14.8], [2.3 + lean, -14.6], [2.2 + lean, -12.4], [-2.4 + lean, -12.6]], pal.mid);
  e6Poly(ctx, [[-1.6 + lean, -13.6], [1.8 + lean, -13.5], [1.8, -9.8], [-1.6, -9.9]], m.gunMid, m.edge, 0.42);

  // 凯夫拉/FAST 战术头盔 + 青蓝战术护目镜或夜视仪
  const hx = lean * 1.1;
  const hy = -17.4;
  e6Poly(ctx, [[hx - 1.4, hy - 1.0], [hx + 1.4, hy - 1.0], [hx + 1.4, hy + 1.8], [hx - 1.2, hy + 1.8]], darkSpec ? m.specDark : m.skinLit, m.edge, 0.48);
  e6Poly(ctx, [[hx - 2.3, hy - 0.6], [hx - 2.0, hy - 2.7], [hx + 0.2, hy - 3.3], [hx + 2.2, hy - 2.2], [hx + 2.0, hy - 0.5]], cShade, m.edge, 0.55);
  if (darkSpec) {
    // 特种部队招牌「四目发光青蓝夜视仪（Pan-NVG）」！
    e6Poly(ctx, [[hx + 0.4, hy - 2.2], [hx + 3.2, hy - 2.0], [hx + 3.2, hy - 0.5], [hx + 0.4, hy - 0.7]], m.gunDark, m.edge, 0.42);
    ctx.beginPath();
    ctx.arc(hx + 2.2, hy - 1.3, 0.75, 0, Math.PI * 2);
    ctx.arc(hx + 3.1, hy - 1.2, 0.65, 0, Math.PI * 2);
    ctx.fillStyle = m.cyanGlow;
    ctx.fill();
    if (opts) beaconPulse(ctx, opts, hx + 2.6, hy - 1.25, 1.4, m.cyanGlow, back ? 1.0 : 0.2);
  } else {
    e6Poly(ctx, [[hx - 0.2, hy - 1.4], [hx + 2.1, hy - 1.4], [hx + 2.1, hy - 0.4], [hx - 0.2, hy - 0.4]], m.glassLit);
  }

  if (withRifle) {
    ctx.save();
    if (opts?.pose?.turn !== undefined && darkSpec) {
      const kick = (opts.pose.kick ?? 0) * 0.7;
      ctx.translate(-0.4 + lean, -12.0);
      ctx.rotate(opts.pose.turn);
      ctx.translate(0.4 - lean - kick, 12.0);
    }
    e6Seg(ctx, -0.4 + lean, -12.0, darkSpec ? 10.6 : 9.2, -13.0, m.edge, 2.2);
    e6Seg(ctx, -0.4 + lean, -12.0, darkSpec ? 10.6 : 9.2, -13.0, m.gunDark, 1.3);
    e6Seg(ctx, 4.4, -12.4, 5.2, -9.8, m.gunDark, 1.2);
    e6Seg(ctx, 2.4, -13.4, 4.6, -13.6, m.steelMid, 0.9);
    if (darkSpec) {
      // 消音器 + 细弱青色激光指示线
      e6Seg(ctx, 8.6, -12.9, 11.4, -13.1, m.steelMid, 1.6);
      ctx.beginPath();
      ctx.arc(12.2, -13.2, 0.75, 0, Math.PI * 2);
      ctx.fillStyle = m.cyanGlow;
      ctx.fill();
      if (opts) beaconPulse(ctx, opts, 12.2, -13.2, 1.5, m.cyanGlow, back ? 1.8 : 0.5);
    }
    ctx.restore();
  }
  ctx.restore();
}

/* =========================================================================
   8. 机械化步兵（cnt_mechinf · 380 金 · 攻 54 · 甲 7 · 射程 4 · 移 3）：
   步战协同经典构图——高大履带步兵战车（IFV：30mm 速射机炮塔 + 炮塔侧挂双联反坦克导弹箱）
   + 伴随推进的下车战术步兵（一眼区分本体双人越野摩托与纯坦克！）
   ========================================================================= */
function paintCntMechInf(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra6ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  e6Shadow(ctx, -1.0, 1.6, 13.4, 4.8);

  // 履带式步兵战车（IFV，偏左后方，车身高大斜边 + 后舱门）
  ctx.save();
  ctx.translate(-2.4, -0.6);
  e6Poly(ctx, [[-11.0, -0.6], [8.8, -3.6], [11.2, -1.0], [9.2, 2.2], [-9.4, 4.0], [-11.8, 1.4]], m.gunDark, m.edge, 0.7);
  tread(ctx, opts, -9.2, 3.2, 18.2, -2.6);
  // 高大铝合金斜甲车体（明显比坦克更高更方短）
  e6Poly(ctx, [
    [-11.2, -2.4], [-9.6, -9.2], [4.6, -9.4], [11.4, -4.6],
    [9.4, -0.8], [-10.2, 1.2],
  ], m.armorMid, m.edge, 0.72);
  e6Poly(ctx, [[-9.4, -9.0], [-3.8, -11.2], [6.4, -10.8], [10.8, -4.8], [4.6, -9.2]], m.armorLit, m.edge, 0.56);
  headlight(ctx, opts, 10.4, -4.4);
  // 侧面阵营色带与步兵射击观察窗
  e6Poly(ctx, [[-10.4, -6.2], [7.2, -6.8], [8.0, -4.8], [-10.2, -4.2]], pal.mid);
  e6Poly(ctx, [[-10.2, -6.1], [-2.2, -6.4], [-2.0, -4.6], [-10.0, -4.3]], pal.lit);
  for (const px of [-7.6, -4.6, -1.6]) {
    e6Poly(ctx, [[px, -7.8], [px + 1.6, -7.8], [px + 1.6, -6.6], [px, -6.6]], m.glassLit);
  }
  // 小巧步战车双人炮塔 + 30mm 细长链炮 + 侧挂双联反坦克导弹箱！
  ctx.save();
  ctx.translate(2.4, 0.6);
  trainGun(ctx, opts);
  ctx.translate(-2.4, -0.6);
  e6Poly(ctx, [[-4.4, -9.4], [-3.4, -14.0], [3.2, -14.2], [4.6, -9.6]], m.armorLit, m.edge, 0.62);
  e6Poly(ctx, [[-5.6, -14.6], [-2.6, -15.0], [-2.2, -11.6], [-5.2, -11.2]], m.whiteMid, m.edge, 0.5);
  e6Seg(ctx, 4.0, -12.0, 14.2, -14.0, m.edge, 2.5);
  e6Seg(ctx, 4.0, -12.0, 14.2, -14.0, m.gunDark, 1.45);
  e6Seg(ctx, -3.4, -13.6, -5.2, -21.2, m.gunDark, 0.7);
  ctx.restore();
  ctx.restore();

  // 右前侧伴随推进的下车步兵（蹲射姿态，强化「步战协同」识别！）
  ctx.save();
  ctx.translate(8.4, 3.0);
  ctx.scale(0.86, 0.86);
  e6Shadow(ctx, 1.0, 0.6, 3.8, 1.6);
  drawModernSoldier(ctx, pal, m, true, false, true, opts, opts.march?.front, false);
  ctx.restore();

  ctx.restore();
}

/* =========================================================================
   9. 特种部队（cnt_specops · 460 金 · 攻 56 · 射程 4 · 移 4）：
   双人深炭黑暗夜特战渗透小组——深炭黑作战服 + 发光青蓝四目夜视仪（NVG）
   + 消音卡宾枪激光红/青点 + 后排特战员背负迷你战术通信无人机天线！
   ========================================================================= */
function paintCntSpecOps(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra6ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 后左掩护特战员（背负电子战通信背包与微光天线）
  ctx.save();
  ctx.translate(-4.6, -2.0);
  reactRank(ctx, opts, true);
  ctx.scale(0.92, 0.92);
  e6Shadow(ctx, 1.0, 0.6, 4.2, 1.7);
  e6Poly(ctx, [[-4.8, -14.2], [-2.2, -14.4], [-2.0, -9.2], [-4.6, -9.2]], m.specDark, m.edge, 0.48);
  e6Seg(ctx, -3.6, -14.4, -4.6, -22.2, m.steelLit, 0.85);
  ctx.beginPath();
  ctx.arc(-4.6, -22.6, 0.85, 0, Math.PI * 2);
  ctx.fillStyle = m.cyanGlow;
  ctx.fill();
  beaconPulse(ctx, opts, -4.6, -22.6, 1.6, m.cyanGlow, 0.6);
  drawModernSoldier(ctx, pal, m, false, true, true, opts, opts.march?.back, true);
  ctx.restore();

  // 前右低姿突进主攻特战员（半蹲激光瞄准，剪影凌厉精锐！）
  ctx.save();
  ctx.translate(3.4, 2.0);
  reactRank(ctx, opts, false);
  ctx.scale(1.0, 1.0);
  e6Shadow(ctx, 1.2, 0.6, 4.4, 1.8);
  drawModernSoldier(ctx, pal, m, true, true, true, opts, opts.march?.front, false);
  ctx.restore();

  ctx.restore();
}

/* =========================================================================
   10. 反坦克导弹（cnt_atgm · 400 金 · 攻 66 · 射程 5 · 移 2）：
   标枪/红箭-12 便携式反坦克导弹班——三脚架架设的洁净银白粗大导弹发射筒
   + 发光青蓝热成像制导仪 + 跪姿导弹射手与观测副手 + 沙袋旁备用发射筒！
   ========================================================================= */
function paintCntAtgm(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra6ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  e6Shadow(ctx, 0.8, 1.6, 11.4, 4.0);

  // 后左观察副手（持双筒热成像观瞄器）
  ctx.save();
  ctx.translate(-6.2, -1.6);
  reactRank(ctx, opts, true);
  ctx.scale(0.86, 0.86);
  drawModernSoldier(ctx, pal, m, true, false, false, opts, opts.march?.back, true);
  // 手举观测仪
  e6Poly(ctx, [[1.6, -14.8], [4.6, -15.4], [4.8, -13.6], [1.8, -13.0]], m.gunDark, m.edge, 0.42);
  e6Poly(ctx, [[3.8, -15.2], [4.8, -15.2], [4.8, -13.8], [3.8, -13.8]], m.cyanGlow);
  beaconPulse(ctx, opts, 4.3, -14.5, 1.4, m.cyanGlow, 0.4);
  ctx.restore();

  // 主射手（蹲踞发射架旁）
  ctx.save();
  ctx.translate(-1.2, 1.6);
  reactRank(ctx, opts, false);
  ctx.scale(0.92, 0.92);
  drawModernSoldier(ctx, pal, m, true, false, false, opts, opts.march?.front, false);
  e6Poly(ctx, [[1.2, -11.4], [2.4, -10.8], [5.4, -9.8], [4.4, -8.8]], m.armorLit, m.edge, 0.45);
  ctx.restore();

  // 标志性「重型碳钢三脚架 + 粗壮洁净银白反坦克导弹发射筒 + 热成像瞄准盒」
  e6Seg(ctx, 5.4, -8.8, 1.4, 1.6, m.gunDark, 1.4);
  e6Seg(ctx, 5.4, -8.8, 9.6, 1.2, m.gunDark, 1.4);
  e6Seg(ctx, 5.4, -8.8, 5.8, -0.6, m.gunMid, 1.15);

  ctx.save();
  trainGun(ctx, opts);
  // 粗大银白/灰绿导弹发射管（微仰 12° + 前后端黑色防撞护帽 + 阵营环带）
  e6Seg(ctx, -1.6, -8.6, 14.8, -12.6, m.edge, 4.6);
  e6Seg(ctx, -1.6, -8.6, 14.8, -12.6, m.whiteTop, 3.3);
  e6Seg(ctx, -2.2, -8.4, 0.2, -9.0, m.gunDark, 4.2);
  e6Seg(ctx, 13.0, -12.2, 15.2, -12.7, m.gunDark, 4.4);
  e6Seg(ctx, 4.8, -10.2, 8.2, -11.0, pal.mid, 3.4);
  // 发射管旁发光青蓝热成像控制单元（CLU）
  e6Poly(ctx, [[3.4, -12.6], [7.6, -13.2], [7.8, -10.2], [3.6, -9.6]], m.armorMid, m.edge, 0.5);
  e6Poly(ctx, [[6.2, -12.8], [7.8, -12.8], [7.8, -11.0], [6.2, -11.0]], m.cyanGlow);
  beaconPulse(ctx, opts, 7.0, -11.9, 1.6, m.cyanGlow, 1.3);
  // 导弹发射口微微露出的橙红导引头尖端
  ctx.beginPath();
  ctx.arc(15.2, -12.7, 1.05, 0, Math.PI * 2);
  ctx.fillStyle = m.redTip;
  ctx.fill();
  ctx.restore();

  // 前方卧放备用导弹筒与浅色防护袋
  e6Seg(ctx, 4.2, 2.2, 12.6, 1.4, m.edge, 3.0);
  e6Seg(ctx, 4.2, 2.2, 12.6, 1.4, m.whiteMid, 1.9);
  e6Seg(ctx, 7.6, 1.9, 9.6, 1.7, pal.lit, 2.0);

  ctx.restore();
}

/* =========================================================================
   11. 工程兵团（cnt_engineer · 320 金 · 建造者 · 移 2）：
   现代军用重型轮式「伸缩臂工程起重机车（Crane Truck）」+ 手持平板工程兵
   （醒目高举的工程橙伸缩大吊臂 + 钢索吊钩与悬吊银钢梁，显著区别于本体履带挖斗车 `ct_sapper`！）
   ========================================================================= */
function paintCntEngineer(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra6ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 后左站立穿橙色安全马甲的现代工程指挥官
  ctx.save();
  ctx.translate(-8.6, -1.6);
  ctx.scale(0.84, 0.84);
  e6Shadow(ctx, 1.0, 0.5, 3.6, 1.5);
  drawModernSoldier(ctx, pal, m, false, false, false, opts, undefined, true);
  // 安全橙马甲与白安全帽
  e6Poly(ctx, [[-2.0, -14.0], [2.2, -13.8], [2.2, -9.6], [-2.0, -9.8]], m.amber, m.edge, 0.42);
  e6Poly(ctx, [[1.8, -12.8], [5.4, -13.8], [5.8, -10.6], [2.2, -9.6]], m.cyanGlow, m.gunDark, 0.65);
  beaconPulse(ctx, opts, 3.8, -11.8, 1.6, m.cyanGlow, 0.3);
  ctx.restore();

  // 现代 6×6 重型军用工程起重机车
  e6Shadow(ctx, 2.2, 2.0, 12.8, 4.6);
  e6Poly(ctx, [[-6.8, -0.8], [11.6, -3.6], [12.4, -0.8], [-6.2, 2.2]], m.gunDark, m.edge, 0.65);
  // 车身银白底盘箱与阵营条 + 外伸稳固液压支腿
  e6Poly(ctx, [[-6.8, -3.4], [11.4, -5.8], [12.2, -2.4], [-6.4, 0.4]], m.whiteLit, m.edge, 0.68);
  e6Poly(ctx, [[-6.4, -2.4], [4.6, -3.8], [4.6, -1.8], [-6.4, -0.4]], pal.mid);
  e6Seg(ctx, -4.4, 0.2, -6.2, 3.6, m.amber, 1.4);
  e6Seg(ctx, 5.2, -1.2, 6.2, 2.6, m.amber, 1.4);

  // 前部银白蓝玻璃低矮工程车驾驶室
  e6Poly(ctx, [[4.6, -2.8], [4.8, -10.0], [11.2, -9.8], [12.8, -5.8], [12.8, -2.4], [4.6, -1.8]], m.whiteTop, m.edge, 0.68);
  e6Poly(ctx, [[7.2, -9.0], [11.0, -8.8], [12.0, -6.4], [7.2, -6.4]], m.glassLit, m.edge, 0.45);
  headlight(ctx, opts, 12.4, -4.6);
  ctx.beginPath();
  ctx.arc(7.4, -10.8, 0.95, 0, Math.PI * 2);
  ctx.fillStyle = m.amber;
  ctx.fill();
  beaconPulse(ctx, opts, 7.4, -10.8, 1.8, m.amber, 1.1);

  // 后置旋转起重机底座 + 标志性「高耸斜伸工程橙+银白多节伸缩大吊臂 + 钢索与悬吊重型钢梁！」
  e6Poly(ctx, [[-6.0, -3.8], [-5.4, -9.6], [2.4, -10.2], [3.0, -4.4]], m.amber, m.edge, 0.62);
  e6Poly(ctx, [[-5.6, -8.6], [2.2, -9.2], [2.4, -7.4], [-5.6, -6.8]], pal.mid);
  // 粗壮伸缩起重主臂（斜指右上高空）
  ctx.save();
  const swing = (opts.pose?.joints?.front.strike ?? 0) * 0.34 - (opts.pose?.joints?.front.load ?? 0) * 0.18;
  settle(ctx, -3.2, -8.6, swing + (opts.idle?.sway ?? 0) * 0.032);
  e6Seg(ctx, -3.2, -8.6, 12.4, -24.8, m.edge, 4.4);
  e6Seg(ctx, -3.2, -8.6, 12.4, -24.8, m.amber, 3.0);
  e6Seg(ctx, 4.8, -16.8, 13.8, -26.2, m.whiteTop, 1.8);
  e6Seg(ctx, 0.2, -8.8, 4.8, -16.8, m.steelLit, 1.15);
  // 垂直钢丝绳 + 滑轮吊钩 + 悬吊的预制钢梁
  ctx.save();
  if (opts.idle) settle(ctx, 13.6, -25.8, -opts.idle.sway * 0.06);
  e6Seg(ctx, 13.6, -25.8, 13.6, -14.8, m.gunDark, 0.85);
  e6Poly(ctx, [[12.6, -15.4], [14.6, -15.4], [14.2, -13.6], [13.0, -13.6]], m.amber, m.edge, 0.45);
  e6Seg(ctx, 10.4, -12.6, 16.8, -13.4, m.edge, 2.4);
  e6Seg(ctx, 10.4, -12.6, 16.8, -13.4, m.steelLit, 1.3);
  ctx.restore();
  ctx.restore();

  // 三枚大工程越野胎
  const travel = opts.march?.travel ?? opts.pose?.joints?.travel ?? 0;
  for (const [wx, wy] of [[-4.0, 1.6], [1.4, 0.9], [9.4, -0.4]] as const) {
    ctx.beginPath();
    ctx.arc(wx, wy, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = m.gunDark;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.62;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wx, wy, 1.05, 0, Math.PI * 2);
    ctx.fillStyle = m.amber;
    ctx.fill();
    wheelMark(ctx, wx, wy, 2.5, travel);
  }

  ctx.restore();
}

/* =========================================================================
   12. 物流集团（cnt_logistics · 330 金 · 经济 · 移 3）：
   现代化双层堆叠标准集装箱重型多式联运载具——区别于本体单箱平头卡车 `ct_logistics`：
   超长重型平板车 + 两层错叠「红/蓝主集装箱 + 顶层洁净银白冷链高柜」+ 智能调度蓝屏与橙色警示灯！
   ========================================================================= */
function paintCntLogistics(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra6ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  e6Shadow(ctx, 0.6, 2.2, 15.2, 5.0);

  // 超长重型多轴集装箱平板底盘
  e6Poly(ctx, [[-14.6, -1.0], [13.2, -4.4], [13.8, -1.2], [-14.0, 2.2]], m.gunDark, m.edge, 0.68);

  // 下层：巨型阵营色标准波纹 ISO 集装箱（底层满载）
  e6Poly(ctx, [[-14.8, -10.2], [-7.2, -13.8], [7.6, -13.0], [3.6, -9.2]], pal.lit, m.edge, 0.62);
  e6Poly(ctx, [[-14.8, -10.2], [3.6, -9.2], [3.6, -1.6], [-14.8, -0.2]], pal.mid, m.edge, 0.72);
  e6Poly(ctx, [[-14.6, -6.2], [3.4, -5.6], [3.4, -4.0], [-14.6, -4.6]], m.whiteTop);
  for (let i = 1; i <= 5; i++) {
    const t = i / 6;
    e6Seg(ctx, -14.8 + t * 18.4, -10.0 + t * 1.0, -14.8 + t * 18.4, -0.4 - t * 1.2, pal.shade, 0.6);
  }

  // 上层标志性「第二层叠放洁净银白精密冷链高柜」（双层叠箱，瞬间区别本体单箱卡车！）
  e6Poly(ctx, [[-13.0, -17.6], [-6.6, -20.6], [5.8, -19.8], [1.8, -16.6]], m.whiteTop, m.edge, 0.65);
  e6Poly(ctx, [[-13.0, -17.6], [1.8, -16.6], [1.8, -9.4], [-13.0, -10.2]], m.whiteLit, m.edge, 0.7);
  // 上层冷链柜蔚蓝科技条纹 + 发光青蓝智能物流传感器面板
  e6Poly(ctx, [[-12.8, -14.6], [1.6, -13.8], [1.6, -12.0], [-12.8, -12.8]], m.glassMid);
  e6Poly(ctx, [[-2.4, -15.8], [1.0, -15.6], [1.0, -13.2], [-2.4, -13.4]], m.cyanGlow, m.gunDark, 0.45);
  beaconPulse(ctx, opts, -0.7, -14.5, 1.7, m.cyanGlow, 0.8);
  // 集装箱四角橙色锁扣（Twist-lock）
  for (const [lx, ly] of [[-12.8, -10.2], [1.6, -9.4], [-12.8, -17.4], [1.6, -16.6]] as const) {
    ctx.beginPath();
    ctx.arc(lx, ly, 0.75, 0, Math.PI * 2);
    ctx.fillStyle = m.amber;
    ctx.fill();
  }

  // 前部紧凑型无人/自动驾驶流线重卡牵引车头（全景蔚蓝弧形挡风玻璃 + 青光激光雷达头）
  e6Poly(ctx, [[4.2, -11.4], [12.0, -11.0], [14.2, -6.6], [14.2, -2.4], [4.2, -1.8]], m.whiteTop, m.edge, 0.7);
  e6Poly(ctx, [[4.2, -11.4], [8.4, -13.4], [12.8, -12.8], [12.0, -11.0]], m.whiteLit, m.edge, 0.55);
  e6Poly(ctx, [[6.8, -10.4], [11.8, -10.2], [13.2, -7.0], [6.8, -7.0]], m.glassLit, m.edge, 0.48);
  e6Poly(ctx, [[11.2, -5.2], [14.0, -5.2], [14.0, -4.0], [11.2, -4.0]], m.amber);
  headlight(ctx, opts, 13.8, -4.6);
  e6Poly(ctx, [[8.6, -13.6], [11.4, -13.4], [11.4, -12.4], [8.6, -12.6]], m.cyanGlow, m.gunDark, 0.4);
  beaconPulse(ctx, opts, 10.0, -13.0, 1.6, m.cyanGlow, 1.9);

  // 四枚重型多式联运轮胎
  const travel = opts.march?.travel ?? opts.pose?.joints?.travel ?? 0;
  for (const [wx, wy] of [[-11.8, 1.4], [-7.0, 0.8], [-2.2, 0.2], [10.2, -1.4]] as const) {
    ctx.beginPath();
    ctx.arc(wx, wy, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = m.gunDark;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wx, wy, 1.0, 0, Math.PI * 2);
    ctx.fillStyle = m.whiteLit;
    ctx.fill();
    wheelMark(ctx, wx, wy, 2.4, travel);
  }

  ctx.restore();
}

/* =========================================================================
   13. 复合装甲墙（cnt_armorwall · 240 金 · 甲 20 · 建筑）：
   现代模块化复合陶瓷反应装甲防爆墙——洁净银白斜切钢筋基体 + 外挂深灰倾斜复合装甲模块块
   + 醒目阵营条与黄黑防爆底纹 + 顶置青蓝微光电子警戒传感器柱（甲 20 顶级壁垒感！）
   ========================================================================= */
function paintCntArmorWall(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra6ModMat(opts.dim);
  e6Poly(ctx, [[-14.8, 2.0], [6.0, -3.6], [16.6, 2.0], [1.4, 6.4]], 'rgba(20, 25, 30, 0.34)');

  // 洁净银白预制防爆基座
  e6Poly(ctx, [[-14.4, 1.8], [-12.0, -2.2], [12.0, -2.2], [14.4, 1.8], [11.8, 4.6], [-11.8, 4.6]], m.whiteShade, m.edge, 0.68);
  // 斜切现代银白复合装甲主墙体
  e6Poly(ctx, [[-13.8, 1.6], [-12.4, -10.8], [12.4, -10.8], [13.8, 1.6]], m.whiteMid, m.edge, 0.74);
  e6Poly(ctx, [[-13.6, 1.4], [-12.2, -10.6], [-2.8, -10.6], [-3.4, 1.4]], m.whiteLit);

  // 标志性「四块大倾角深灰陶瓷复合反应装甲（ERA）护盾板」
  for (const bx of [-9.4, -3.2, 3.2, 9.4]) {
    e6Poly(ctx, [[bx - 2.6, 0.4], [bx - 2.2, -7.8], [bx + 2.2, -7.8], [bx + 2.6, 0.4]], m.armorMid, m.edge, 0.56);
    e6Poly(ctx, [[bx - 2.4, 0.2], [bx - 2.0, -7.6], [bx + 0.1, -7.6], [bx, 0.2]], m.armorLit);
  }

  // 墙面居中高辨识阵营识别亮条 + 底部橙黑警戒条
  e6Poly(ctx, [[-12.8, -5.0], [12.8, -5.0], [13.0, -2.8], [-13.0, -2.8]], pal.mid);
  e6Poly(ctx, [[-12.8, -5.0], [0.0, -5.0], [0.0, -2.8], [-13.0, -2.8]], pal.lit);
  e6Poly(ctx, [[-11.4, 1.6], [11.4, 1.6], [11.6, 3.2], [-11.6, 3.2]], m.amber, m.gunDark, 0.45);
  for (const hx of [-8.4, -2.8, 2.8, 8.4]) {
    e6Seg(ctx, hx - 1.0, 3.2, hx + 0.8, 1.6, m.gunDark, 1.2);
  }

  // 倾斜顶帽 + 双侧青蓝光电警戒传感桩
  e6Poly(ctx, [[-13.4, -10.8], [-10.8, -13.8], [10.8, -13.8], [13.4, -10.8], [12.4, -9.4], [-12.4, -9.4]], m.whiteTop, m.edge, 0.72);
  for (const sx of [-9.6, 9.6]) {
    e6Seg(ctx, sx, -12.4, sx, -16.8, m.steelLit, 1.1);
    ctx.beginPath();
    ctx.arc(sx, -17.2, 1.05, 0, Math.PI * 2);
    ctx.fillStyle = m.cyanGlow;
    ctx.fill();
    beaconPulse(ctx, opts, sx, -17.2, 1.8, m.cyanGlow, sx < 0 ? 0.2 : 1.8);
  }
}

/* =========================================================================
   14. 加固地堡（cnt_bunker · 420 金 · 攻 36 · 甲 16 · 射程 4 · 建筑）：
   现代隐身多面体超厚抗钻地弹防空/火力加固地堡——极低矮宽大的银白+哑光深灰隐身折面壳体
   + 发光青蓝光电火控射孔与双管速射炮 + 双侧主动防御拦截雷达荚（明显区别于高耸本体 `ct_pillbox`！）
   ========================================================================= */
function paintCntBunker(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra6ModMat(opts.dim);
  e6Poly(ctx, [[-14.8, 2.0], [5.8, -4.6], [17.4, 1.6], [1.4, 7.2]], 'rgba(20, 25, 30, 0.36)');

  // 宽阔隐身斜坡混凝土护基与侧翼抗爆斜甲
  e6Poly(ctx, [[-15.0, 1.0], [-9.2, -4.8], [9.2, -4.8], [15.0, 1.0], [9.4, 5.4], [-9.4, 5.4]], m.asphalt, m.edge, 0.65);

  // 低趴宽阔多面体隐身复合装甲堡体（左亮面 / 中立面 / 右暗面）
  e6Poly(ctx, [[-14.4, 0.4], [-11.4, -8.2], [-6.8, -5.8], [-8.8, 4.2]], m.whiteLit, m.edge, 0.72);
  e6Poly(ctx, [[-8.8, 4.2], [-6.8, -5.8], [6.8, -5.8], [8.8, 4.2]], m.whiteMid, m.edge, 0.74);
  e6Poly(ctx, [[8.8, 4.2], [6.8, -5.8], [11.4, -8.2], [14.4, 0.4]], m.whiteShade, m.edge, 0.72);

  // 超厚隐身折面防钻地弹装甲顶壳（扁平宽大六角折顶，无高塔，突出“深埋加固地堡”感！）
  e6Poly(ctx, [[-12.2, -8.2], [-7.0, -13.2], [7.0, -13.2], [12.2, -8.2], [7.2, -5.4], [-7.2, -5.4]], m.armorMid, m.edge, 0.74);
  e6Poly(ctx, [[-11.6, -8.2], [-6.8, -12.8], [2.4, -12.8], [-1.0, -5.8], [-7.0, -5.8]], m.armorLit);
  e6Poly(ctx, [[-5.2, -10.8], [5.2, -10.8], [6.8, -8.6], [-6.8, -8.6]], m.whiteTop, m.edge, 0.52);

  // 深凹宽射孔 + 青蓝光电火控模块 + 伸出的现代双联重型速射机炮
  e6Poly(ctx, [[-6.4, -3.6], [6.4, -3.6], [6.0, -0.6], [-6.0, -0.6]], '#14191f', m.whiteTop, 0.55);
  e6Poly(ctx, [[-5.6, -3.0], [-2.8, -3.0], [-2.8, -1.2], [-5.6, -1.2]], m.cyanGlow);
  beaconPulse(ctx, opts, -4.2, -2.1, 1.5, m.cyanGlow, 0.4);
  ctx.save();
  trainGun(ctx, opts);
  e6Seg(ctx, -0.6, -2.0, -0.8, 3.2, m.edge, 2.7);
  e6Seg(ctx, -0.6, -2.0, -0.8, 3.2, m.gunDark, 1.7);
  e6Seg(ctx, 2.6, -2.0, 3.8, 2.8, m.edge, 2.7);
  e6Seg(ctx, 2.6, -2.0, 3.8, 2.8, m.gunDark, 1.7);
  ctx.restore();

  // 底部阵营醒目折线色条
  e6Poly(ctx, [[-8.2, 1.6], [8.2, 1.6], [8.4, 3.4], [-8.4, 3.4]], pal.mid);
  e6Poly(ctx, [[-8.2, 1.6], [0.0, 1.6], [0.0, 3.4], [-8.4, 3.4]], pal.lit);

  // 顶部双侧「主动防御（APS）小相控阵拦截雷达荚」
  for (const ax of [-5.8, 5.8]) {
    e6Poly(ctx, [[ax - 1.8, -11.4], [ax + 1.8, -11.4], [ax + 1.4, -14.2], [ax - 1.4, -14.2]], m.whiteLit, m.edge, 0.52);
    e6Poly(ctx, [[ax - 1.0, -13.6], [ax + 1.0, -13.6], [ax + 1.0, -12.2], [ax - 1.0, -12.2]], m.cyanGlow);
    beaconPulse(ctx, opts, ax, -12.9, 1.6, m.cyanGlow, ax < 0 ? 0.9 : 2.3);
  }
}

/* =========================================================================
   15. 前进指挥所（cnt_hq · 400 金 · 甲 11 · 建筑）：
   现代野战数字化 C4ISR 前进指挥方舱——洁净银白扩展式军用战术方舱 + 发光蔚蓝全景指挥大屏窗
   + 标志性「倾斜巨大银白抛物面卫星通信锅（Satellite Dish）」+ 高挑伸缩数字通信塔 + 阵营军旗！
   （与本体圆球雷达罩+停机坪 `camp6` 轮廓截然不同！）
   ========================================================================= */
function paintCntHq(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra6ModMat(opts.dim);
  e6Poly(ctx, [[-13.6, 1.4], [2.4, -6.2], [15.8, 1.2], [1.0, 7.0]], 'rgba(20, 25, 30, 0.34)');

  // 现代拼接式战地复合铺板基坪
  e6Poly(ctx, [[-13.4, 0.0], [0.0, -6.6], [13.4, 0.0], [0.0, 6.0]], m.asphalt, m.edge, 0.68);
  e6Poly(ctx, [[-12.4, 0.0], [0.0, -5.8], [12.4, 0.0], [0.0, 5.2]], m.whiteShade);

  // 扩展式「银白现代数字化野战指挥方舱」主舱体（左前展开指挥区 + 右侧发电机/数据舱）
  e6Poly(ctx, [[-11.2, -0.4], [-11.2, -10.2], [-1.2, -5.6], [-1.2, 4.2]], m.whiteLit, m.edge, 0.7);
  e6Poly(ctx, [[-1.2, 4.2], [-1.2, -5.6], [7.6, -9.8], [7.6, -0.2]], m.whiteMid, m.edge, 0.7);
  e6Poly(ctx, [[-11.2, -10.2], [-2.4, -14.4], [7.6, -9.8], [-1.2, -5.6]], m.whiteTop, m.edge, 0.68);
  // 舱顶阵营识别双色带
  e6Poly(ctx, [[-11.0, -9.6], [-1.4, -5.2], [-1.4, -3.6], [-11.0, -8.0]], pal.mid);
  e6Poly(ctx, [[-1.2, -5.2], [7.4, -9.4], [7.4, -7.8], [-1.2, -3.6]], pal.shade);

  // 发光全景数字化战术指挥窗（内部呈现青蓝全息战况屏！）
  e6Poly(ctx, [[-9.6, -6.4], [-2.6, -3.2], [-2.6, 0.8], [-9.6, -2.4]], m.glassShade, m.gunDark, 0.6);
  e6Poly(ctx, [[-8.8, -5.4], [-3.4, -2.8], [-3.4, -0.4], [-8.8, -3.0]], m.cyanGlow);
  beaconPulse(ctx, opts, -6.1, -2.9, 1.9, m.cyanGlow, 0.6);
  e6Seg(ctx, -7.8, -3.8, -4.4, -2.2, m.whiteTop, 0.7);

  // 右前外置静音军用野战柴油发电机箱（工程橙标识）
  e6Poly(ctx, [[4.6, 2.6], [4.6, -1.6], [9.8, -3.8], [9.8, 0.4]], m.armorMid, m.edge, 0.56);
  e6Poly(ctx, [[4.6, -1.6], [7.4, -2.8], [11.6, -1.0], [9.8, -3.8]], m.armorLit);
  e6Poly(ctx, [[5.4, -0.4], [8.8, -1.8], [8.8, -0.8], [5.4, 0.6]], m.amber);

  // 标志性「巨大斜指苍穹洁净银白抛物面卫星通信锅（Satellite Dish）」（1× 瞬间认出前进指挥所！）
  e6Seg(ctx, -4.4, -11.4, -4.4, -16.8, m.gunMid, 1.8);
  ctx.save();
  ctx.translate(-4.6, -19.2);
  ctx.rotate(-0.42 + (opts.idle ? opts.idle.sway * 0.08 : 0));
  // 抛物面卫星锅背壳
  ctx.beginPath();
  ctx.ellipse(-0.8, 0.4, 5.2, 2.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.whiteShade;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.62;
  ctx.stroke();
  // 受光洁净锅面与中心馈源青光接收器
  ctx.beginPath();
  ctx.ellipse(0.0, 0.0, 5.0, 2.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.whiteTop;
  ctx.fill();
  ctx.strokeStyle = m.whiteMid;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  e6Seg(ctx, 0.0, 0.0, 0.0, -4.6, m.gunDark, 0.9);
  ctx.beginPath();
  ctx.arc(0.0, -4.8, 1.05, 0, Math.PI * 2);
  ctx.fillStyle = m.cyanGlow;
  ctx.fill();
  beaconPulse(ctx, opts, 0.0, -4.8, 1.8, m.cyanGlow, 1.4);
  ctx.restore();

  // 右后伸缩高挑数据链天线塔 + 阵营指挥旗
  e6Seg(ctx, 4.8, -10.2, 4.8, -24.4, m.steelLit, 1.05);
  e6Seg(ctx, 3.0, -19.4, 6.6, -19.4, m.steelLit, 0.75);
  ctx.beginPath();
  ctx.arc(4.8, -24.8, 1.0, 0, Math.PI * 2);
  ctx.fillStyle = m.cyanGlow;
  ctx.fill();
  beaconPulse(ctx, opts, 4.8, -24.8, 1.8, m.cyanGlow, 0.2);
  e6Poly(ctx, flutter(opts.idle, [[5.0, -23.6], [11.6, -22.2], [10.4, -20.4], [11.8, -18.8], [5.0, -19.6]]), pal.mid, m.edge, 0.48);
  e6Poly(ctx, flutter(opts.idle, [[5.0, -23.4], [8.8, -22.6], [8.4, -19.8], [5.0, -20.2]]), pal.lit);
}

export const ERA6_MOD_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  cnt_heli: { paint: paintCntHeli, ringRx: 13.4, ringRy: 5.2, barY: 6.0, hitTop: 29 },
  cnt_uav: { paint: paintCntUav, ringRx: 13.0, ringRy: 5.0, barY: 5.8, hitTop: 28 },
  cnt_destroyer: { paint: paintCntDestroyer, waterUnit: true, barY: 6.8, hitTop: 27 },
  cnt_mbt: { paint: paintCntMbt, ringRx: 14.8, ringRy: 6.2, barY: 6.8, hitTop: 25 },
  cnt_sph: { paint: paintCntSph, ringRx: 14.0, ringRy: 5.8, barY: 6.4, hitTop: 30 },
  cnt_mlrs: { paint: paintCntMlrs, ringRx: 14.0, ringRy: 5.8, barY: 6.4, hitTop: 27 },
  cnt_sam: { paint: paintCntSam, ringRx: 14.0, ringRy: 5.8, barY: 6.4, hitTop: 29 },
  cnt_mechinf: { paint: paintCntMechInf, ringRx: 13.6, ringRy: 5.6, barY: 6.2, hitTop: 23 },
  cnt_specops: { paint: paintCntSpecOps, ringRx: 10.6, ringRy: 4.5, barY: 5.4, hitTop: 25 },
  cnt_atgm: { paint: paintCntAtgm, ringRx: 12.0, ringRy: 5.0, barY: 5.6, hitTop: 21 },
  cnt_engineer: { paint: paintCntEngineer, ringRx: 13.8, ringRy: 5.8, barY: 6.4, hitTop: 28 },
  cnt_logistics: { paint: paintCntLogistics, ringRx: 14.4, ringRy: 5.8, barY: 6.4, hitTop: 23 },
  cnt_armorwall: { paint: paintCntArmorWall, ringRx: 14.4, ringRy: 5.8, barY: 6.2, hitTop: 19 },
  cnt_bunker: { paint: paintCntBunker, ringRx: 14.6, ringRy: 6.0, barY: 6.6, hitTop: 18 },
  cnt_hq: { paint: paintCntHq, ringRx: 13.8, ringRy: 5.9, barY: 6.6, hitTop: 27 },
};
