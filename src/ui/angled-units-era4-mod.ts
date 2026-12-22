/**
 * 时代军备（`era-arms`）· **时代 4（蒸汽 / 工业大战）**全 13 个补充兵种与工事的贴图注册表。
 *
 * 严格独立于原版 `ERA4_UNIT_SPECS`（不改动 `angled-units-era4.ts` 一行），
 * 本文件包含 7 个堑壕步兵/特种兵/工事画法，并合入 `angled-units-era4-mod-a.ts` 的 6 个重装/火炮/工业建筑。
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import {
  getSteamModMat,
  spoly,
  sseg,
  sshadow,
  paintSteamMarkI,
  paintSteamRailwayGun,
  paintSteamHowitzer,
  paintSteamTrenchMortar,
  paintSteamSteelworks,
  paintSteamPillbox,
} from './angled-units-era4-mod-a.ts';
import type { SteamModMat } from './angled-units-era4-mod-a.ts';
import { walkingLegs, type Step } from './march.ts';
import { reactRank } from './combat-reaction.ts';
import { breathe, settle } from './idle.ts';
import { trainGun } from './combat-steam.ts';

function drawSteamLegs(ctx: CanvasRenderingContext2D, m: SteamModMat, stride = 0.95, step?: Step): void {
  if (step?.weight) return walkingLegs(ctx, step, m.edge, m.khakiMid, m.khakiShade, m.ironDark, 8.5);
  spoly(ctx, [[-2.4, -9.6], [-0.4, -9.6], [-1.8 - stride, -0.2], [-3.6 - stride, -0.4]], m.khakiShade, m.edge, 0.46);
  spoly(ctx, [[0.4, -9.6], [2.4, -9.4], [3.4 + stride, 0.0], [1.4 + stride, 0.0]], m.khakiMid, m.edge, 0.46);
  spoly(ctx, [[-3.8 - stride, -2.2], [-1.6 - stride, -2.2], [-1.6 - stride, 0.0], [-3.8 - stride, 0.0]], m.ironDark);
  spoly(ctx, [[1.4 + stride, -2.2], [3.6 + stride, -2.2], [3.6 + stride, 0.2], [1.4 + stride, 0.2]], m.ironDark);
}

function drawGasMaskHead(ctx: CanvasRenderingContext2D, m: SteamModMat, hx: number, hy: number, helmetStyle: 'stahlhelm' | 'brodie' = 'stahlhelm'): void {
  // 标志性防毒面具（深灰猪嘴滤毒罐 + 双大圆护目镜！）
  spoly(ctx, [[hx - 1.6, hy - 1.2], [hx + 1.8, hy - 1.2], [hx + 2.4, hy + 1.4], [hx + 0.8, hy + 2.4], [hx - 1.6, hy + 1.6]], m.ironMid, m.edge, 0.46);
  // 滤毒罐鼻嘴
  spoly(ctx, [[hx + 1.0, hy + 0.4], [hx + 3.2, hy + 1.0], [hx + 2.8, hy + 2.6], [hx + 0.6, hy + 2.0]], m.steelShade, m.edge, 0.4);
  // 双护目镜片
  ctx.beginPath();
  ctx.arc(hx + 0.4, hy - 0.1, 0.85, 0, Math.PI * 2);
  ctx.fillStyle = '#c8ecf0';
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.32;
  ctx.stroke();

  if (helmetStyle === 'stahlhelm') {
    // 德式一战 M16 护耳深钢盔
    spoly(ctx, [
      [hx - 2.6, hy - 0.6], [hx - 2.2, hy - 3.2], [hx + 0.4, hy - 3.6], [hx + 2.6, hy - 1.8], [hx + 2.2, hy - 0.8], [hx - 0.6, hy - 0.8],
    ], m.steelShade, m.edge, 0.48);
  } else {
    // 宽檐布罗迪钢盔
    spoly(ctx, [[hx - 3.4, hy - 1.0], [hx + 3.4, hy - 1.0], [hx + 2.0, hy - 3.2], [hx - 2.0, hy - 3.2]], m.steelMid, m.edge, 0.48);
  }
}

/* =========================================================================
   4-4a. 堑壕突击队（ind_trenchraider · 195 金 · 3甲 / 42攻 / stealth）
   双人一战暴风突击队：M16 深钢盔 + 防毒面具 + 卡其战壕大衣与阵营臂章 + 冲锋枪与木柄手榴弹/战壕钉棒
   ========================================================================= */
function drawOneTrenchRaider(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, m: SteamModMat, front: boolean, opts: AngledUnitPaintOpts): void {
  sshadow(ctx, 1.2, 0.6, 4.6, 1.8);
  drawSteamLegs(ctx, m, front ? 1.15 : 0.9, front ? opts.march?.front : opts.march?.back);
  reactRank(ctx, opts, !front);
  breathe(ctx, opts.idle, !front);

  // 卡其战壕大衣 + 胸前弹药袋 + 阵营肩带臂章
  spoly(ctx, [[-3.4, -10.2], [3.2, -10.0], [3.8, -6.2], [-3.8, -6.4]], m.khakiShade, m.edge, 0.44);
  spoly(ctx, [[-3.2, -16.4], [3.0, -16.2], [2.8, -9.6], [-3.0, -9.8]], m.khakiMid, m.edge, 0.5);
  spoly(ctx, [[-3.0, -16.2], [0.2, -16.1], [0.0, -9.8], [-2.8, -9.9]], m.khakiLit);
  spoly(ctx, [[-3.2, -16.4], [3.0, -16.2], [2.8, -14.2], [-3.0, -14.4]], pal.mid);
  sseg(ctx, -2.4, -15.6, 2.2, -10.2, m.woodDark, 0.9);

  drawGasMaskHead(ctx, m, 0.4, -18.2, 'stahlhelm');

  if (front) {
    settle(ctx, 0, -12.4, opts.pose?.turn ?? 0);
    ctx.translate(-(opts.pose?.kick ?? 0), 0);
    // 前排：平端一战短管战壕冲锋枪/霰弹枪 + 腰插木柄手榴弹
    sseg(ctx, -1.6, -12.4, 11.6, -13.4, m.edge, 2.1);
    sseg(ctx, -1.6, -12.4, 3.8, -12.8, m.woodMid, 1.25);
    sseg(ctx, 3.8, -12.8, 11.6, -13.4, m.ironDark, 1.15);
    // 下挂弹匣
    sseg(ctx, 6.2, -13.0, 5.4, -10.0, m.ironDark, 1.1);
    spoly(ctx, [[1.8, -14.8], [5.4, -13.2], [4.6, -12.0], [1.2, -13.6]], m.khakiLit, m.edge, 0.38);
  } else {
    // 后排：高举木柄手榴弹准备投掷！
    settle(ctx, 2, -14.8, (opts.pose?.drive ?? 0) * 1.01 - (opts.pose?.brace ?? 0) * 0.78);
    spoly(ctx, [[1.8, -15.0], [3.2, -14.8], [6.4, -19.2], [4.8, -19.8]], m.khakiLit, m.edge, 0.4);
    if (!opts.pose?.fired) {
      sseg(ctx, 5.6, -19.4, 7.6, -23.6, m.woodLit, 1.1);
      spoly(ctx, [[6.4, -25.4], [9.2, -24.2], [8.2, -22.2], [5.6, -23.4]], m.ironMid, m.edge, 0.42);
    }
  }
}

function paintSteamTrenchRaider(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getSteamModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.save();
  ctx.translate(-3.4, -2.6);
  ctx.scale(0.92, 0.92);
  drawOneTrenchRaider(ctx, pal, m, false, opts);
  ctx.restore();
  ctx.save();
  ctx.translate(3.0, 1.4);
  ctx.scale(0.98, 0.98);
  drawOneTrenchRaider(ctx, pal, m, true, opts);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   4-4b. 毒气兵（ind_gas · 230 金 · 3甲 / 36攻 / 破甲2）
   双人防化毒气小队：长管防毒面具 + 背负黄绿氯气钢瓶 + 向前喷出浓烈黄绿色毒气云团！
   ========================================================================= */
function drawOneGasTrooper(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, m: SteamModMat, front: boolean, dim: boolean, opts: AngledUnitPaintOpts): void {
  const gasLit = dim ? '#b8c4a6' : '#c6f542';
  const gasMid = dim ? '#909e80' : '#7cc429';
  sshadow(ctx, 1.2, 0.6, 4.6, 1.8);
  drawSteamLegs(ctx, m, front ? 0.95 : 0.85, front ? opts.march?.front : opts.march?.back);
  reactRank(ctx, opts, !front);
  breathe(ctx, opts.idle, !front);

  // 背后背负的毒气高压钢瓶（鲜明黄绿罐体！）
  spoly(ctx, [[-5.6, -17.4], [-2.4, -17.4], [-2.2, -9.8], [-5.8, -9.8]], gasMid, m.edge, 0.48);
  spoly(ctx, [[-5.4, -17.2], [-3.8, -17.2], [-3.8, -10.0], [-5.6, -10.0]], gasLit);
  spoly(ctx, [[-4.8, -18.8], [-3.2, -18.8], [-3.2, -17.4], [-4.8, -17.4]], m.brassLit, m.edge, 0.36);

  spoly(ctx, [[-3.2, -16.4], [3.0, -16.2], [2.8, -9.6], [-3.0, -9.8]], m.khakiShade, m.edge, 0.5);
  spoly(ctx, [[-3.0, -16.2], [2.8, -16.0], [2.8, -14.0], [-3.0, -14.2]], pal.mid);
  drawGasMaskHead(ctx, m, 0.4, -18.2, 'brodie');

  settle(ctx, 0, -12.8, opts.pose?.turn ?? 0);
  // 喷毒软管与黄铜喷管
  sseg(ctx, -3.6, -12.6, 9.6, -13.4, m.edge, 1.9);
  sseg(ctx, 1.2, -12.8, 9.6, -13.4, m.brassLit, 1.0);
  spoly(ctx, [[1.8, -14.8], [5.4, -13.2], [4.6, -12.0], [1.2, -13.6]], m.khakiLit, m.edge, 0.38);

  if (front && !opts.combat && !opts.reaction?.fatal) {
    if (opts.idle) settle(ctx, 9.6, -13.4, 0.14 * opts.idle.wind, 0.5 * opts.idle.breath);
    // 喷出的浓烈黄绿毒气云团（一眼区分于火焰喷射器的红黄烈焰！）
    ctx.fillStyle = dim ? 'rgba(155, 175, 135, 0.55)' : 'rgba(154, 232, 48, 0.68)';
    for (const [gx, gy, gr] of [[11.8, -13.4, 2.4], [14.6, -14.4, 3.2], [17.4, -13.2, 2.8], [15.0, -11.4, 2.2]] as const) {
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = gasLit;
    ctx.beginPath();
    ctx.arc(13.6, -13.8, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintSteamGasTrooper(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getSteamModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.save();
  ctx.translate(-3.4, -2.6);
  ctx.scale(0.92, 0.92);
  drawOneGasTrooper(ctx, pal, m, false, opts.dim, opts);
  ctx.restore();
  ctx.save();
  ctx.translate(3.0, 1.4);
  ctx.scale(0.98, 0.98);
  drawOneGasTrooper(ctx, pal, m, true, opts.dim, opts);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   4-5. 火焰喷射器（ind_flamethrower · 215 金 · 6甲 / 42攻 / 射程 3）
   重甲防焰单兵 + 背后醒目双燃料压力大钢罐 + 喷火长枪喷出炽烈橘金火龙！
   ========================================================================= */
function paintSteamFlamethrower(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getSteamModMat(opts.dim);
  const fOuter = opts.dim ? '#c28d70' : '#ef3c1a';
  const fMid = opts.dim ? '#d6b084' : '#ff9922';
  const fCore = opts.dim ? '#ede5c4' : '#fff8a8';
  ctx.save();
  ctx.scale(opts.facing, 1);

  sshadow(ctx, 1.2, 0.8, 6.0, 2.2);

  // 标志性背负式双大型燃油压力钢罐（红/铜双罐并联，一眼认出喷火兵！）
  spoly(ctx, [[-8.6, -19.2], [-5.2, -19.2], [-5.0, -9.2], [-8.8, -9.2]], m.steelShade, m.edge, 0.56);
  spoly(ctx, [[-6.0, -19.8], [-2.6, -19.8], [-2.4, -9.4], [-6.2, -9.4]], m.ironMid, m.edge, 0.56);
  spoly(ctx, [[-5.6, -19.4], [-4.0, -19.4], [-4.0, -9.8], [-5.8, -9.8]], m.steelLit);
  // 罐顶黄铜阀门与输油软管
  spoly(ctx, [[-7.6, -21.0], [-3.4, -21.0], [-3.4, -19.2], [-7.6, -19.2]], m.brassLit, m.edge, 0.42);
  ctx.beginPath();
  ctx.moveTo(-3.6, -11.4);
  ctx.quadraticCurveTo(0.2, -8.2, 4.4, -12.6);
  ctx.strokeStyle = m.ironDark;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  drawSteamLegs(ctx, m, 1.05, opts.march?.front);
  reactRank(ctx, opts, false);
  breathe(ctx, opts.idle, false);

  // 厚重 6 甲防火钢胸甲 + 阵营肩护
  spoly(ctx, [[-3.4, -16.8], [3.4, -16.6], [3.0, -9.6], [-3.2, -9.8]], m.steelMid, m.edge, 0.56);
  spoly(ctx, [[-3.1, -16.6], [0.4, -16.5], [0.2, -9.8], [-2.9, -9.9]], m.steelLit);
  spoly(ctx, [[-3.6, -17.0], [3.6, -16.8], [3.4, -14.6], [-3.4, -14.8]], pal.mid, m.edge, 0.44);
  drawGasMaskHead(ctx, m, 0.4, -18.8, 'stahlhelm');

  trainGun(ctx, opts);
  // 喷火长枪与猛烈前喷的炽热三层火舌！
  sseg(ctx, 1.2, -13.0, 11.4, -13.8, m.edge, 2.3);
  sseg(ctx, 1.2, -13.0, 11.4, -13.8, m.ironDark, 1.3);
  spoly(ctx, [[2.0, -15.2], [6.4, -13.6], [5.4, -12.2], [1.4, -13.8]], m.steelLit, m.edge, 0.42);
  if (!opts.combat && !opts.reaction?.fatal) {
    if (opts.idle) settle(ctx, 11.4, -13.8, 0.19 * opts.idle.wind);
    // 炽烈火舌
    spoly(ctx, [[11.2, -14.4], [20.6, -17.8], [18.4, -14.2], [22.2, -12.4], [17.4, -10.6], [11.2, -13.0]], fOuter);
    spoly(ctx, [[11.4, -14.2], [18.2, -16.2], [16.8, -13.8], [19.4, -12.6], [11.4, -13.2]], fMid);
    spoly(ctx, [[11.6, -14.0], [15.8, -14.4], [11.6, -13.4]], fCore);
  }

  ctx.restore();
}

/* =========================================================================
   4-7. 扫雷兵（mine-sweeper · 110 金 · 3甲 / 移速 3 / clear-mines 排雷）
   钢盔卡其军服 + 耳机头带 + 双手向前斜伸贴地扫描的长柄探雷杆与圆盘探雷头！
   ========================================================================= */
function paintSteamMineSweeper(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getSteamModMat(opts.dim);
  const pulse = opts.dim ? 'rgba(180, 200, 195, 0.35)' : 'rgba(92, 232, 180, 0.48)';
  ctx.save();
  ctx.scale(opts.facing, 1);

  sshadow(ctx, 1.0, 0.8, 5.6, 2.1);

  // 背后探雷电池盒背包
  spoly(ctx, [[-5.6, -16.4], [-2.6, -16.4], [-2.6, -10.4], [-5.6, -10.4]], m.ironMid, m.edge, 0.46);
  spoly(ctx, [[-5.2, -15.4], [-3.2, -15.4], [-3.2, -13.2], [-5.2, -13.2]], m.brassLit);

  drawSteamLegs(ctx, m, 1.05, opts.march?.front);
  reactRank(ctx, opts, false);
  breathe(ctx, opts.idle, false);
  spoly(ctx, [[-3.2, -16.4], [3.2, -16.2], [2.8, -9.6], [-3.0, -9.8]], m.khakiMid, m.edge, 0.52);
  spoly(ctx, [[-3.0, -16.2], [0.2, -16.1], [0.0, -9.8], [-2.8, -9.9]], m.khakiLit);
  spoly(ctx, [[-3.2, -16.4], [3.2, -16.2], [3.0, -14.2], [-3.0, -14.4]], pal.mid);

  // 面庞 + 布罗迪钢盔 + 耳机
  spoly(ctx, [[-1.3, -19.6], [1.5, -19.6], [1.5, -16.4], [-1.3, -16.4]], m.skinLit, m.edge, 0.42);
  spoly(ctx, [[-3.4, -19.2], [3.4, -19.2], [2.0, -21.4], [-2.0, -21.4]], m.steelMid, m.edge, 0.48);

  const arm = opts.pose?.joints?.front;
  const sweep = opts.march ? Math.sin(opts.march.front.phase) * opts.march.front.weight : opts.idle?.sway ?? 0;
  settle(ctx, 1.6, -13.6, -0.095 * sweep - (arm ? 0.48 * arm.load + (0.78 - arm.aim) * arm.strike : 0));
  // 标志性斜向前下方探出的长柄探雷器 + 贴地圆盘探头与微光扫描圈！
  sseg(ctx, 1.6, -13.6, 13.4, -1.6, m.edge, 2.0);
  sseg(ctx, 1.6, -13.6, 13.4, -1.6, m.steelLit, 1.05);
  // 贴地圆盘探雷头
  ctx.beginPath();
  ctx.ellipse(14.2, -0.8, 3.8, 1.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = pulse;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(14.2, -1.2, 2.8, 1.1, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.brassLit;
  ctx.fill();
  ctx.strokeStyle = m.ironDark;
  ctx.lineWidth = 0.55;
  ctx.stroke();
  // 双手把持探雷杆
  spoly(ctx, [[1.8, -15.2], [5.8, -11.4], [4.6, -10.2], [1.0, -14.0]], m.khakiLit, m.edge, 0.42);

  ctx.restore();
}

/* =========================================================================
   4-8b. 战地工兵（ind_sapper · 210 金 · 3甲 · 建造）
   钢盔工兵 + 背后铁丝网卷与木板包 + 高举大号断线钳/工兵铲 + 脚边沙袋木料
   ========================================================================= */
function paintSteamFieldEngineer(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getSteamModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  sshadow(ctx, 1.0, 0.8, 6.4, 2.3);

  if (!opts.march || opts.reaction) {
    // 脚边堆叠的沙袋与钢筋木料（区分于扫雷兵与火器工兵）
    spoly(ctx, [[-9.0, -3.6], [-4.0, -3.6], [-3.8, 0.4], [-9.2, 0.4]], m.khakiMid, m.edge, 0.48);
    spoly(ctx, [[-8.6, -6.2], [-4.4, -6.2], [-4.2, -3.6], [-8.8, -3.6]], m.khakiLit, m.edge, 0.46);

  }
  drawSteamLegs(ctx, m, 0.9, opts.march?.front);
  reactRank(ctx, opts, false);
  breathe(ctx, opts.idle, false);
  spoly(ctx, [[-3.2, -16.4], [3.2, -16.2], [2.8, -9.6], [-3.0, -9.8]], m.khakiMid, m.edge, 0.52);
  spoly(ctx, [[-3.0, -16.2], [0.2, -16.1], [0.0, -9.8], [-2.8, -9.9]], m.khakiLit);
  spoly(ctx, [[-3.4, -16.6], [3.2, -16.4], [3.0, -14.2], [-3.2, -14.4]], pal.mid);
  // 背后背负一卷便携铁丝网圈
  ctx.beginPath();
  ctx.arc(-4.2, -14.2, 2.6, 0, Math.PI * 2);
  ctx.strokeStyle = m.ironDark;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  spoly(ctx, [[-1.3, -19.6], [1.5, -19.6], [1.5, -16.4], [-1.3, -16.4]], m.skinLit, m.edge, 0.42);
  spoly(ctx, [[-3.4, -19.2], [3.4, -19.2], [2.0, -21.4], [-2.0, -21.4]], m.steelShade, m.edge, 0.48);

  const arm = opts.pose?.joints?.front;
  if (arm) settle(ctx, 4, -12, -0.56 * arm.load + (1.21 + arm.aim) * arm.strike);
  // 右手高举重型断线钳/铁锤，左手提工具箱
  sseg(ctx, 5.2, -11.4, 8.6, -21.2, m.edge, 2.1);
  sseg(ctx, 5.2, -11.4, 8.6, -21.2, m.woodLit, 1.15);
  spoly(ctx, [[6.0, -22.8], [11.6, -21.0], [10.8, -18.2], [5.2, -20.0]], m.ironDark, m.steelLit, 0.5);
  spoly(ctx, [[2.0, -15.2], [6.2, -12.6], [5.2, -11.4], [1.4, -14.0]], m.khakiLit, m.edge, 0.42);

  ctx.restore();
}

/* =========================================================================
   4-3b. 铁丝网（ind_wire · 60 金 · 4甲 · 建筑）
   经典一战蛇腹形螺旋铁丝网（Concertina Wire）：X 形钢桩 + 多环银黑缠绕刺线圈 + 警示阵营牌
   ========================================================================= */
function paintSteamWire(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getSteamModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  spoly(ctx, [[-12.8, 1.2], [12.8, 0.6], [15.4, 3.8], [-9.4, 4.2]], 'rgba(24, 24, 24, 0.28)');

  // 泥土弹坑底基与四根交叉斜插钢桩
  spoly(ctx, [[-12.2, 2.0], [-9.8, -2.0], [9.8, -2.0], [12.2, 2.0], [0.0, 3.4]], m.stoneShade, m.edge, 0.48);
  for (const px of [-8.8, -3.0, 3.0, 8.8]) {
    sseg(ctx, px - 1.4, 1.6, px + 1.8, -10.8, m.ironDark, 1.7);
    sseg(ctx, px + 1.4, 1.6, px - 1.8, -10.8, m.steelShade, 1.5);
  }

  // 标志性五环层叠螺旋蛇腹铁丝网圈（一眼认出铁丝网！）
  for (let i = 0; i < 5; i++) {
    const cx = -8.2 + i * 4.1;
    const cy = -5.6 + (i % 2 === 0 ? 0.6 : -0.6) + (opts.pose?.joints?.front.strike ?? 0) * Math.sin(i * 3) * 1.7;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 4.2, 5.2, 0.18, 0, Math.PI * 2);
    ctx.strokeStyle = m.ironDark;
    ctx.lineWidth = 1.45;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx + 0.4, cy - 0.3, 3.8, 4.8, 0.18, 0, Math.PI * 2);
    ctx.strokeStyle = m.steelLit;
    ctx.lineWidth = 0.72;
    ctx.stroke();
    // 铁丝尖刺小倒钩
    sseg(ctx, cx - 2.6, cy - 4.4, cx - 1.4, cy - 5.8, m.ironDark, 0.85);
    sseg(ctx, cx + 2.4, cy - 3.8, cx + 3.6, cy - 5.2, m.ironDark, 0.85);
  }

  if (opts.idle) settle(ctx, 9.6, 0, 0.042 * opts.idle.wind);
  // 右侧小阵营警示牌
  sseg(ctx, 9.6, 1.0, 9.6, -15.4, m.ironDark, 1.25);
  spoly(ctx, [[9.8, -15.0], [15.4, -14.2], [14.4, -11.6], [9.8, -11.8]], pal.lit, m.edge, 0.42);

  ctx.restore();
}

/* =========================================================================
   4-9. 混凝土胸墙（ind_concrete · 150 金 · 14甲 · 建筑）
   浇筑钢筋混凝土厚重防弹胸墙（与机枪碉堡同源灰石混凝土语言，14 甲铁壁！）+ 防弹钢板射孔 + 沙袋与铁丝网滚边
   ========================================================================= */
function paintSteamConcrete(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getSteamModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  spoly(ctx, [[-12.8, 1.8], [12.8, 0.8], [16.8, 4.6], [-8.8, 5.2]], 'rgba(24, 24, 24, 0.36)');

  // 右侧浇筑混凝土厚壁 + 斜面防弹顶坡
  spoly(ctx, [[10.0, -13.6], [13.2, -16.2], [13.4, 1.2], [10.6, 2.6]], m.stoneShade, m.edge, 0.66);
  spoly(ctx, [[-10.6, -13.6], [-7.4, -16.2], [13.2, -16.2], [10.0, -13.6]], m.stoneTop, m.edge, 0.62);

  // 正面整块厚重浇筑混凝土防弹胸墙（无石砖缝，改为模板浇筑接缝与外露钢筋铆钉！）
  spoly(ctx, [[-11.8, 2.6], [-10.6, -13.6], [10.0, -13.6], [10.8, 2.6]], m.stoneLit, m.edge, 0.72);
  spoly(ctx, [[-11.5, 2.3], [-10.3, -13.3], [-0.4, -13.3], [-0.6, 2.3]], m.stoneTop);
  // 混凝土浇筑伸缩缝
  sseg(ctx, -3.6, -13.4, -3.8, 2.4, m.stoneShade, 0.55);
  sseg(ctx, 3.6, -13.4, 3.8, 2.4, m.stoneShade, 0.55);

  // 顶部铆接黑铁防弹护盾板与两道观察射孔
  spoly(ctx, [[-9.8, -17.4], [9.4, -17.4], [9.6, -13.4], [-10.0, -13.4]], m.ironMid, m.edge, 0.56);
  spoly(ctx, [[-6.8, -16.2], [-2.6, -16.2], [-2.6, -14.6], [-6.8, -14.6]], '#16181a');
  spoly(ctx, [[2.4, -16.2], [6.6, -16.2], [6.6, -14.6], [2.4, -14.6]], '#16181a');

  // 固定胸墙只有射孔里的巡查灯在移动。
  if (opts.idle) {
    const glint = 0.5 + 0.48 * opts.idle.sway;
    sseg(ctx, 3 + glint * 2, -15.4, 4 + glint * 2, -15.4, '#e2bc72', 0.75);
  }
  // 墙面醒目阵营涂装识别带 + 墙脚沙袋护基
  spoly(ctx, [[-10.6, -9.2], [9.8, -9.2], [10.0, -6.2], [-10.8, -6.2]], pal.mid, m.edge, 0.44);
  spoly(ctx, [[-10.4, -9.0], [-0.4, -9.0], [-0.4, -6.4], [-10.6, -6.4]], pal.lit);
  for (const sx of [-8.8, -4.4, 0.0, 4.4, 8.8]) {
    spoly(ctx, [[sx - 2.0, 0.4], [sx + 2.0, 0.4], [sx + 2.2, 2.8], [sx - 2.2, 2.8]], m.khakiMid, m.edge, 0.4);
  }

  ctx.restore();
}

export const ERA4_MOD_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  // 4-1 ~ 4-3, 4-6, 4-8 重装、火炮与工业建筑
  ind_landship: { paint: paintSteamMarkI, ringRx: 14.4, ringRy: 5.6, barY: 6.2, hitTop: 28 },
  ind_railwaygun: { paint: paintSteamRailwayGun, ringRx: 15.0, ringRy: 5.8, barY: 6.6, hitTop: 31 },
  ind_howitzer: { paint: paintSteamHowitzer, ringRx: 13.0, ringRy: 5.3, barY: 5.8, hitTop: 26 },
  ind_trenchmortar: { paint: paintSteamTrenchMortar, ringRx: 12.2, ringRy: 5.0, barY: 5.6, hitTop: 25 },
  ind_steelworks: { paint: paintSteamSteelworks, ringRx: 13.2, ringRy: 5.4, barY: 6.2, hitTop: 37 },
  ind_pillbox: { paint: paintSteamPillbox, ringRx: 13.0, ringRy: 5.4, barY: 6.2, hitTop: 26 },
  // 4-4 ~ 4-5, 4-7 ~ 4-9 堑壕步兵、特种兵与工事
  ind_trenchraider: { paint: paintSteamTrenchRaider, ringRx: 10.4, ringRy: 4.4, hitTop: 28 },
  ind_gas: { paint: paintSteamGasTrooper, ringRx: 10.6, ringRy: 4.5, hitTop: 26 },
  ind_flamethrower: { paint: paintSteamFlamethrower, ringRx: 10.8, ringRy: 4.5, hitTop: 27 },
  'mine-sweeper': { paint: paintSteamMineSweeper, ringRx: 11.2, ringRy: 4.6, hitTop: 26 },
  ind_sapper: { paint: paintSteamFieldEngineer, ringRx: 10.6, ringRy: 4.5, hitTop: 27 },
  ind_wire: { paint: paintSteamWire, ringRx: 12.4, ringRy: 5.0, barY: 5.6, hitTop: 22 },
  ind_concrete: { paint: paintSteamConcrete, ringRx: 12.6, ringRy: 5.2, barY: 5.8, hitTop: 24 },
};
