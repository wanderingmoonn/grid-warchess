/**
 * 「奇想」（Fantasy）时代 4 其余 13 个单位（含 3 名时代 4 英雄；龙骑兵已在主入口注册）
 * 的斜俯视 3D 微缩绘制模块。
 *
 * 严格遵循解剖对称、无缝腰腿衔接、实心颈部与完整双臂规范，并呈现时代 4 的高阶质感
 * （鎏金板甲、炼金背包、多头九头蛇、烈焰凤凰、圣旗骑士长等）：
 *
 * 覆盖单位（13）：
 *   1. royal-king        国王（330金 · 10甲/120血 · 王命/守护光环）
 *   2. royal-guard       皇家守卫（255金 · 10甲 · 阵列/盾墙）
 *   3. alchemist         炼金术士（240金 · 火魔23/溅射/6弹药）
 *   4. werewolf          狼人（235金 · 狂暴/嗜血）
 *   5. two-head-giant    双头巨人（300金 · 2段连击/攻城大师）
 *   6. siren             海妖（200金 · 水军/射程3/拖入深海）
 *   7. elementalist      元素召唤师（280金 · 召唤四大元素）
 *   8. vampire           吸血鬼（235金 · 空/吸血）
 *   9. clockwork-golem   机关傀儡（245金 · 9甲/机械/盾墙）
 *  10. hydra             九头蛇（360金 · 115血/强再生/攻城大师）
 *  11. phoenix           不死鸟（480金 · 时代 4 英雄 · 空/重生/烈焰俯冲）
 *  12. assassin-master   刺客大师（430金 · 时代 4 英雄 · 收割/隐匿）
 *  13. holy-knight-lord  神圣骑士长（470金 · 时代 4 英雄 · 14甲/170血/圣旗）
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import { walkingLegs } from './march.ts';
import { breathe } from './idle.ts';
import { drawWingGust, flapPhase, frontWingPt, magicGlow, sideWingPt, wingStroke, type WingKinematics } from './combat-fantasy.ts';
import {
  drawGroundShadow,
  getEra2FantasyMat,
  poly,
  strokeSeg,
  type FantasyEra2Mat,
} from './angled-units-fantasy-era2a.ts';

function drawFaceNeck(ctx: CanvasRenderingContext2D, m: FantasyEra2Mat, hx: number, hy: number): void {
  poly(ctx, [[hx - 0.9, hy + 1.0], [hx + 0.9, hy + 1.0], [hx + 1.0, hy + 3.0], [hx - 1.0, hy + 3.0]], m.skinShade);
  poly(ctx, [
    [hx - 1.6, hy - 1.3], [hx + 1.5, hy - 1.3], [hx + 1.8, hy + 0.5],
    [hx + 0.9, hy + 2.0], [hx - 1.1, hy + 2.0], [hx - 1.7, hy + 0.5],
  ], m.skinLit, m.edge, 0.52);
  poly(ctx, [[hx + 0.2, hy - 1.1], [hx + 1.4, hy - 1.1], [hx + 1.6, hy + 0.5], [hx + 0.8, hy + 1.8], [hx + 0.1, hy + 1.8]], m.skinShade);
}

/* =========================================================================
   1. 国王（royal-king · 330 金 · 10甲 / 120血 · 王命 / 守护光环）
   威严鎏金王者板甲 + 貂绒白边宽大阵营王袍 + 高举王权金剑 + 王冠金盾与黄金皇冠
   ========================================================================= */
function paintRoyalKing(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const swing = f ? f.strike * 1.18 - f.load * 0.54 : 0;
  const fl = (opts.idle?.wind ?? 0);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 0.9, 8.4, 3.3, 0.35);

  // 宽大貂绒白边阵营王者披风
  ctx.save();
  ctx.translate(-4.4, -18.4);
  ctx.rotate(fl * 0.08);
  ctx.translate(4.4, 18.4);
  poly(ctx, [[-4.4, -18.4], [-9.4, -9.2], [-7.8, -0.6], [4.8, -1.0], [5.2, -17.6]], pal.shade, m.edge, 0.56);
  poly(ctx, [[-4.2, -18.2], [-8.4, -9.4], [-7.2, -1.6], [-2.8, -2.0], [-1.8, -17.8]], pal.mid);
  ctx.restore();
  // 白色貂绒领肩滚边
  poly(ctx, [[-5.6, -18.8], [5.2, -18.4], [5.4, -16.2], [-5.8, -16.6]], m.clothLit, m.edgeSoft, 0.44);

  // 重型鎏金钢护腿（实心连至王袍裙 -11.0）
  if (opts.march) {
    walkingLegs(ctx, opts.march.front, m.edge, m.steelLit, m.steelShade, m.ironDark, 11.0);
  } else {
    poly(ctx, [[-3.4, -11.0], [-0.7, -11.0], [-1.8, -0.4], [-4.2, -0.5]], m.steelShade, m.edge, 0.54);
    poly(ctx, [[0.5, -11.0], [3.2, -10.8], [4.0, -0.2], [1.4, -0.2]], m.steelLit, m.edge, 0.54);
  }

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.09);

  // 鎏金滚边王者战袍裙 + 全覆金银胸铠
  poly(ctx, [[-4.0, -11.4], [3.8, -11.2], [4.6, -5.2], [-4.4, -5.4]], pal.mid, m.goldLit, 0.58);
  poly(ctx, [[-3.8, -11.2], [0.2, -11.1], [0.0, -5.4], [-4.1, -5.5]], pal.lit);

  poly(ctx, [[-4.0, -18.6], [3.8, -18.2], [3.6, -10.8], [-3.8, -11.0]], m.steelLit, m.goldLit, 0.62);
  poly(ctx, [[-2.0, -17.8], [2.0, -17.6], [1.8, -11.2], [-2.0, -11.4]], pal.mid);
  // 胸前金狮纹章
  poly(ctx, [[0.0, -16.4], [1.2, -14.6], [0.0, -12.8], [-1.2, -14.6]], m.goldLit);

  // 对称鎏金厚重肩铠
  poly(ctx, [[-5.2, -18.6], [-1.8, -18.8], [-1.8, -15.4], [-5.2, -15.6]], m.goldLit, m.edge, 0.52);
  poly(ctx, [[1.8, -18.6], [5.2, -18.2], [5.0, -15.0], [1.8, -15.4]], m.goldMid, m.edge, 0.52);

  // 实心脖颈 + 蓄须王者头颅 + 嵌宝黄金大皇冠
  const hx = 0.0;
  const hy = -20.8;
  drawFaceNeck(ctx, m, hx, hy);
  poly(ctx, [[hx - 1.4, hy + 0.8], [hx + 1.5, hy + 0.8], [hx + 0.8, hy + 2.8], [hx - 0.8, hy + 2.8]], m.hairDark);
  poly(ctx, [
    [hx - 2.4, hy - 1.0], [hx - 2.8, hy - 4.4], [hx - 1.1, hy - 2.8],
    [hx, hy - 5.2], [hx + 1.1, hy - 2.8], [hx + 2.8, hy - 4.4], [hx + 2.4, hy - 1.0],
  ], m.goldLit, m.edge, 0.5);
  poly(ctx, [[hx - 2.3, hy - 1.8], [hx + 2.3, hy - 1.8], [hx + 2.3, hy - 1.0], [hx - 2.3, hy - 1.0]], pal.lit);

  // 右臂高举黄金王权阔剑（号令晋升「王命」姿态！）
  ctx.save();
  ctx.translate(3.8, -16.8);
  ctx.rotate(swing);
  ctx.translate(-3.8, 16.8);
  poly(ctx, [[3.0, -17.4], [4.6, -17.0], [7.2, -13.6], [5.6, -12.4], [2.8, -15.4]], m.steelLit, m.edge, 0.48);
  strokeSeg(ctx, 5.4, -11.4, 6.8, -13.8, m.leatherDark, 1.35);
  strokeSeg(ctx, 4.4, -14.2, 8.6, -12.6, m.goldLit, 1.35);
  poly(ctx, [[5.9, -13.8], [10.4, -27.2], [11.4, -25.4], [7.2, -13.2]], m.steelLit, m.edge, 0.52);
  strokeSeg(ctx, 6.6, -14.0, 10.4, -25.6, m.goldLit, 0.6);
  ctx.restore();

  // 左臂持黄金王冠纹章鸢形重盾
  poly(ctx, [[-4.8, -16.8], [-3.2, -16.6], [-3.4, -12.8], [-5.0, -13.0]], m.steelMid, m.edge, 0.46);
  poly(ctx, [[-6.4, -16.4], [-1.4, -16.2], [-1.8, -9.0], [-4.0, -6.2], [-6.6, -9.2]], pal.mid, m.goldLit, 1.0);
  poly(ctx, [[-6.1, -16.0], [-3.9, -16.0], [-4.0, -6.8], [-6.3, -9.3]], pal.lit);
  poly(ctx, [[-5.1, -11.8], [-4.8, -13.6], [-4.0, -12.4], [-3.2, -13.6], [-2.9, -11.8]], m.goldLit);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   2. 皇家守卫（royal-guard · 255 金 · 10甲 · 阵列免疫溅射 / 盾墙）
   华丽羽冠全覆鎏金板甲卫士 + 落地金边皇家巨型塔盾 + 高耸皇家银金战戟
   ========================================================================= */
function paintRoyalGuard(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const swing = f ? f.strike * 0.92 - f.load * 0.36 : 0;
  const fl = (opts.idle?.wind ?? 0);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 0.8, 7.6, 3.0);

  // 全覆钢护腿（实心连至战裙 -10.8）
  if (opts.march) {
    walkingLegs(ctx, opts.march.front, m.edge, m.steelLit, m.steelShade, m.ironDark, 10.8);
  } else {
    poly(ctx, [[-3.2, -10.8], [-0.6, -10.8], [-1.6, -0.4], [-3.8, -0.4]], m.steelShade, m.edge, 0.54);
    poly(ctx, [[0.6, -10.8], [3.2, -10.6], [3.8, -0.2], [1.4, -0.2]], m.steelLit, m.edge, 0.54);
  }

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.08);

  // 皇家金边阵营护裙与重胸铠
  poly(ctx, [[-3.8, -11.4], [3.6, -11.2], [4.2, -5.6], [-4.0, -5.8]], pal.mid, m.goldMid, 0.54);
  poly(ctx, [[-3.8, -18.0], [3.6, -17.6], [3.4, -10.6], [-3.6, -10.8]], m.steelLit, m.edge, 0.58);
  poly(ctx, [[-1.6, -17.4], [1.6, -17.2], [1.4, -11.0], [-1.6, -11.2]], pal.mid);
  poly(ctx, [[-4.6, -18.2], [-1.6, -18.4], [-1.6, -15.2], [-4.6, -15.4]], m.steelLit, m.goldLit, 0.52);
  poly(ctx, [[1.6, -18.0], [4.6, -17.6], [4.4, -14.8], [1.6, -15.0]], m.steelMid, m.goldLit, 0.52);

  // 实心护颈 + 封闭皇家羽冠大盔 + 高扬阵营长翎
  poly(ctx, [[-1.4, -19.2], [1.5, -19.0], [1.8, -17.6], [-1.6, -17.8]], m.steelShade);
  ctx.save();
  ctx.translate(-1.2, -23.8);
  ctx.rotate(fl * 0.16);
  ctx.translate(1.2, 23.8);
  poly(ctx, [[-1.2, -23.8], [-6.8, -25.8], [-5.2, -22.2], [-1.0, -21.8]], pal.lit, m.edgeSoft, 0.42);
  ctx.restore();
  poly(ctx, [
    [-2.1, -21.0], [-1.9, -23.4], [0.1, -24.8], [2.1, -23.2], [2.2, -21.0], [1.4, -19.0], [-1.4, -19.0],
  ], m.steelLit, m.edge, 0.56);
  strokeSeg(ctx, -1.2, -21.2, 1.5, -21.2, m.ironDark, 0.72);
  strokeSeg(ctx, 0.1, -24.6, 0.1, -19.4, m.goldLit, 0.65);

  // 右臂紧握高耸皇家银金战戟（Halberd）
  ctx.save();
  ctx.translate(4.6, -15.2);
  ctx.rotate(swing);
  ctx.translate(-4.6, 15.2);
  poly(ctx, [[2.6, -16.8], [4.2, -16.4], [6.2, -12.8], [4.8, -11.8], [2.4, -14.8]], m.steelLit, m.edge, 0.48);
  strokeSeg(ctx, 5.2, 0.4, 7.0, -27.4, m.edge, 2.05);
  strokeSeg(ctx, 5.2, 0.4, 7.0, -27.4, m.woodMid, 1.15);
  // 戟尖与月牙斧刃
  poly(ctx, [[6.4, -27.0], [7.2, -31.2], [7.8, -26.8]], m.steelLit, m.edge, 0.46);
  poly(ctx, [[6.8, -26.2], [11.0, -24.8], [10.4, -20.6], [6.6, -22.4]], m.steelLit, m.goldLit, 0.52);
  poly(ctx, [[6.4, -24.8], [3.6, -24.0], [6.4, -22.8]], m.goldLit, m.edge, 0.42);
  ctx.restore();

  // 左臂持落地皇家金边巨型塔盾（阵列免疫溅射的核心视觉！）
  poly(ctx, [[-7.2, -17.4], [-1.0, -17.2], [-1.2, -2.0], [-4.2, -0.4], [-7.0, -2.2]], m.steelLit, m.goldLit, 0.96);
  poly(ctx, [[-6.2, -15.8], [-2.0, -15.6], [-2.2, -3.4], [-4.2, -2.0], [-6.0, -3.6]], pal.mid);
  poly(ctx, [[-6.0, -15.6], [-4.1, -15.6], [-4.2, -2.4], [-5.8, -3.7]], pal.lit);
  strokeSeg(ctx, -4.1, -14.8, -4.2, -3.4, m.goldLit, 0.78);
  strokeSeg(ctx, -5.8, -11.2, -2.4, -11.1, m.goldLit, 0.78);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   3. 炼金术士（alchemist · 240 金 · 火魔23 / 溅射 / 6弹药）
   铜镜护目兜帽 + 背后发光玻璃药液铜罐背包 + 围裙挂瓶 + 右手高抛烈焰烧瓶与左手翠绿药瓶
   ========================================================================= */
function paintAlchemist(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const fireLit = opts.dim ? '#d8c59e' : '#ffe36e';
  const fireMid = opts.dim ? '#b59272' : '#ff7b24';
  const vialGreen = opts.dim ? '#96b59a' : '#65e88b';
  const f = opts.pose?.joints?.front;
  const throwAng = f ? f.release * 0.72 - f.load * 0.48 + f.aim * 0.16 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.2, 0.7, 6.6, 2.5);

  // 稳健皮裤长靴（实心接腰 -9.8）
  if (opts.march) {
    walkingLegs(ctx, opts.march.front, m.edge, m.leatherMid, m.leatherDark, m.ironDark, 9.8);
  } else {
    poly(ctx, [[-2.4, -9.8], [-0.4, -9.8], [-1.8, -0.4], [-3.4, -0.5]], m.leatherDark, m.edge, 0.48);
    poly(ctx, [[0.3, -9.8], [2.3, -9.6], [3.0, -0.2], [1.2, -0.2]], m.leatherMid, m.edge, 0.48);
  }

  ctx.save();
  breathe(ctx, opts.idle);

  // 背后发光铜框玻璃炼金药液背包罐（一眼区分普通法师与炼金术士！）
  poly(ctx, [[-6.8, -17.2], [-2.0, -17.0], [-2.0, -8.8], [-6.8, -9.0]], m.goldMid, m.edge, 0.54);
  poly(ctx, [[-6.1, -15.8], [-2.7, -15.6], [-2.7, -10.2], [-6.1, -10.4]], fireMid);
  poly(ctx, [[-5.8, -15.2], [-4.2, -15.2], [-4.2, -11.0], [-5.8, -11.0]], fireLit);
  magicGlow(ctx, opts, -4.4, -13.0, 2.6, fireLit, 0.3);
  // 顶部铜管弯嘴
  strokeSeg(ctx, -4.4, -17.0, -4.4, -19.2, m.goldLit, 1.15);
  strokeSeg(ctx, -4.4, -19.2, -2.4, -18.8, m.goldLit, 0.95);

  // 厚皮炼金大围裙 + 阵营罩袍披肩 + 挂满腰带药剂瓶
  poly(ctx, [[-3.2, -10.4], [3.0, -10.2], [3.6, -5.2], [-3.4, -5.4]], m.leatherMid, m.edge, 0.52);
  poly(ctx, [[-3.0, -16.0], [3.0, -15.8], [2.8, -9.6], [-3.0, -9.8]], pal.mid, m.edge, 0.54);
  poly(ctx, [[-2.8, -15.8], [0.4, -15.7], [0.2, -9.8], [-2.8, -9.9]], pal.lit);
  poly(ctx, [[-1.6, -15.4], [1.6, -15.2], [2.0, -5.4], [-2.0, -5.6]], m.leatherLit, m.edgeSoft, 0.44);
  // 腰带小试剂瓶
  ctx.fillStyle = fireMid;
  ctx.fillRect(-2.4, -10.6, 1.0, 1.6);
  ctx.fillStyle = vialGreen;
  ctx.fillRect(1.4, -10.6, 1.0, 1.6);

  // 实心脖颈 + 兜帽头颅 + 醒目黄铜双圆护目镜
  const hx = 0.2;
  const hy = -18.2;
  drawFaceNeck(ctx, m, hx, hy);
  poly(ctx, [
    [hx - 2.6, hy + 0.6], [hx - 2.3, hy - 2.8], [hx + 0.2, hy - 3.6], [hx + 2.4, hy - 2.2], [hx + 2.0, hy - 0.8], [hx - 1.2, hy - 1.0],
  ], pal.shade, m.edge, 0.5);
  // 铜框亮蓝护目镜
  for (const gx of [hx - 0.8, hx + 1.0]) {
    ctx.beginPath();
    ctx.arc(gx, hy - 0.5, 0.95, 0, Math.PI * 2);
    ctx.fillStyle = '#a8f0ff';
    ctx.fill();
    ctx.strokeStyle = m.goldLit;
    ctx.lineWidth = 0.65;
    ctx.stroke();
  }

  // 右臂高举燃烧烈焰炼金瓶（附暖橙火光）+ 左臂平托翠绿试剂瓶
  ctx.save();
  ctx.translate(2.6, -14.8);
  ctx.rotate(throwAng);
  ctx.translate(-2.6, 14.8);
  poly(ctx, [[2.0, -15.2], [3.4, -14.8], [6.2, -16.6], [5.2, -17.8], [1.8, -13.8]], pal.lit, m.edge, 0.46);
  if (!f?.empty) {
    ctx.beginPath();
    ctx.arc(6.6, -18.8, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = opts.dim ? 'rgba(195, 160, 110, 0.26)' : 'rgba(255, 136, 40, 0.36)';
    ctx.fill();
    magicGlow(ctx, opts, 6.6, -18.8, 4.2, fireLit, 1.4);
    ctx.beginPath();
    ctx.arc(6.6, -18.0, 1.9, 0, Math.PI * 2);
    ctx.fillStyle = fireMid;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.46;
    ctx.stroke();
    poly(ctx, [[5.9, -19.8], [7.3, -19.8], [7.1, -21.2], [6.1, -21.2]], m.steelLit, m.edgeSoft, 0.36);
    poly(ctx, [[6.0, -21.2], [6.8, -23.6], [7.6, -21.2]], fireLit);
  }
  ctx.restore();

  poly(ctx, [[-3.6, -15.2], [-2.2, -15.0], [-4.8, -12.4], [-5.8, -13.4]], pal.mid, m.edge, 0.46);
  ctx.beginPath();
  ctx.arc(-6.0, -13.4, 1.45, 0, Math.PI * 2);
  ctx.fillStyle = vialGreen;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.42;
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   4. 狼人（werewolf · 235 金 · 狂暴 / 嗜血）
   魁梧银灰直立巨狼人：厚重蓬松狼鬃 + 獠牙咆哮狼首 + 撕裂阵营腰布与断铁镣铐 + 前扑双利爪
   ========================================================================= */
function paintWerewolf(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const furLit = opts.dim ? '#a6a4a0' : '#8d8c92';
  const furMid = opts.dim ? '#7d7b78' : '#63636b';
  const furDark = opts.dim ? '#555452' : '#3d3d45';
  const eyeRed = opts.dim ? '#c28a80' : '#ff4c3b';
  const f = opts.pose?.joints?.front;
  const swipe = f ? f.strike * 1.15 - f.load * 0.52 : 0;
  const fl = (opts.idle?.wind ?? 0);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 0.9, 8.6, 3.2);

  // 健壮反曲狼人双腿（实心接腰 -9.8）
  if (opts.march) {
    walkingLegs(ctx, opts.march.front, m.edge, furMid, furDark, m.ironDark, 9.8);
  } else {
    poly(ctx, [[-3.6, -9.8], [-0.8, -9.8], [-3.4, -3.6], [-2.2, 0.4], [-4.6, 0.4], [-5.2, -4.0]], furDark, m.edge, 0.54);
    poly(ctx, [[0.6, -9.8], [3.4, -9.6], [4.6, -3.6], [3.8, 0.6], [1.4, 0.6], [2.2, -3.8]], furMid, m.edge, 0.54);
  }

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.14);

  // 蓬松灰狼尾
  ctx.save();
  ctx.translate(-3.4, -8.4);
  ctx.rotate(fl * 0.16);
  ctx.translate(3.4, 8.4);
  poly(ctx, [[-3.4, -9.2], [-9.4, -7.8], [-11.2, -5.0], [-7.8, -5.2], [-3.4, -7.4]], furDark, m.edge, 0.5);
  ctx.restore();

  // 撕裂锯齿阵营战裙
  poly(ctx, [[-4.0, -10.8], [3.8, -10.6], [4.4, -6.2], [2.0, -7.4], [0.0, -5.8], [-2.0, -7.4], [-4.2, -6.4]], pal.mid, m.edge, 0.52);
  poly(ctx, [[-3.8, -10.6], [0.2, -10.5], [0.0, -6.0], [-4.0, -6.5]], pal.lit);

  // 弓背肌肉狼躯 + 蓬松背颈鬃毛 + 胸前斜绷铁链/阵营撕带
  const lean = 1.6;
  poly(ctx, [[-4.8 + lean, -18.8], [4.4 + lean, -18.2], [3.8, -10.0], [-4.0, -10.2]], furMid, m.edge, 0.6);
  poly(ctx, [[-4.4 + lean, -18.5], [0.4 + lean, -18.3], [0.2, -10.2], [-3.8, -10.3]], furLit);
  // 背鬃锯齿轮廓
  poly(ctx, [[-5.6 + lean, -17.6], [-4.2 + lean, -21.2], [-1.0 + lean, -20.6], [2.4 + lean, -20.0], [3.8 + lean, -17.6]], furDark, m.edge, 0.5);
  strokeSeg(ctx, -3.4 + lean, -17.6, 3.2, -11.0, pal.lit, 1.15);

  // 前探咆哮巨狼头颅 + 对称双尖耳 + 血红兽眼与利齿
  const hx = lean + 2.2;
  const hy = -19.8;
  poly(ctx, [[hx - 3.0, -19.0], [hx + 0.6, -18.8], [hx + 0.4, -16.8], [hx - 3.2, -17.0]], furDark);
  poly(ctx, [[hx - 1.6, hy - 1.6], [hx - 2.6, hy - 5.2], [hx - 0.2, hy - 2.2]], furDark, m.edge, 0.44);
  poly(ctx, [[hx + 0.6, hy - 1.8], [hx + 1.6, hy - 5.2], [hx + 2.2, hy - 1.8]], furLit, m.edge, 0.44);
  // 狼吻上颚与张开下颚
  poly(ctx, [[hx - 2.0, hy - 2.0], [hx + 2.2, hy - 1.8], [hx + 5.6, hy + 0.0], [hx + 4.4, hy + 1.2], [hx - 1.6, hy + 1.2]], furLit, m.edge, 0.54);
  poly(ctx, [[hx + 0.6, hy + 1.2], [hx + 4.8, hy + 2.2], [hx + 3.6, hy + 3.0], [hx + 0.0, hy + 2.0]], furDark, m.edge, 0.46);
  poly(ctx, [[hx + 3.0, hy + 1.1], [hx + 3.6, hy + 2.1], [hx + 2.4, hy + 1.1]], m.boneLit);
  ctx.fillStyle = eyeRed;
  ctx.fillRect(hx + 1.2, hy - 0.8, 1.1, 0.7);

  // 双挥舞巨爪前臂（腕部套断铁镣铐）
  ctx.save();
  ctx.translate(-3.6 + lean, -17.4);
  ctx.rotate(-swipe * 0.7);
  ctx.translate(3.6 - lean, 17.4);
  poly(ctx, [[-4.8 + lean, -17.6], [-2.8 + lean, -17.2], [-6.6, -11.8], [-8.4, -12.8]], furDark, m.edge, 0.52);
  strokeSeg(ctx, -7.8, -12.2, -9.8, -10.8, m.boneLit, 0.72);
  strokeSeg(ctx, -7.2, -11.6, -8.8, -9.8, m.boneLit, 0.72);
  ctx.restore();
  ctx.save();
  ctx.translate(3.6 + lean, -17.0);
  ctx.rotate(swipe);
  ctx.translate(-(3.6 + lean), 17.0);
  poly(ctx, [[2.6 + lean, -17.4], [4.6 + lean, -16.8], [8.8, -13.0], [7.2, -11.6]], furLit, m.edge, 0.54);
  poly(ctx, [[6.4, -13.6], [8.4, -12.4], [7.8, -11.4], [5.8, -12.6]], m.ironDark);
  strokeSeg(ctx, 8.2, -12.6, 10.6, -13.6, m.boneLit, 0.78);
  strokeSeg(ctx, 8.0, -12.0, 10.4, -12.2, m.boneLit, 0.78);
  strokeSeg(ctx, 7.6, -11.4, 9.6, -10.8, m.boneLit, 0.72);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   5. 双头巨人（two-head-giant · 300 金 · 2段连击 / 攻城大师）
   硕大双首食人魔巨怪：并立凶悍双头（左右各具表情特征）+ 铁钉护肩 + 右巨木狼牙棒与左重铁流星锤
   ========================================================================= */
function paintTwoHeadGiant(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const skinL = opts.dim ? '#b3a38e' : '#c99c6e';
  const skinM = opts.dim ? '#8f8272' : '#a17549';
  const skinD = opts.dim ? '#685f54' : '#734f2d';
  const f = opts.pose?.joints?.front;
  const swing = f ? f.strike * 1.18 - f.load * 0.56 : 0;
  const step = opts.march ? Math.sin(opts.march.front.phase) * opts.march.front.weight : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.2, 1.1, 10.6, 4.0);

  // 粗壮巨柱双腿与绑皮战靴
  ctx.save();
  ctx.translate(-3.4, -9.8);
  ctx.rotate(step * 0.24);
  ctx.translate(3.4, 9.8);
  poly(ctx, [[-5.6, -9.8], [-1.2, -9.8], [-2.2, 0.6], [-6.4, 0.6]], skinD, m.edge, 0.6);
  poly(ctx, [[-6.5, -3.4], [-2.0, -3.2], [-2.0, 0.9], [-6.7, 0.8]], m.leatherDark);
  ctx.restore();
  ctx.save();
  ctx.translate(3.2, -9.7);
  ctx.rotate(-step * 0.24);
  ctx.translate(-3.2, 9.7);
  poly(ctx, [[1.0, -9.8], [5.4, -9.6], [6.4, 0.8], [2.2, 0.8]], skinM, m.edge, 0.6);
  poly(ctx, [[2.0, -3.4], [6.4, -3.2], [6.6, 1.0], [2.0, 1.0]], m.leatherDark);
  ctx.restore();

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.1);

  // 庞大厚实双肩巨躯 + 阵营皮铁战裙 + 交叉铁链
  poly(ctx, [[-6.8, -19.6], [6.8, -19.4], [5.8, -9.2], [-6.0, -9.4]], skinM, m.edge, 0.64);
  poly(ctx, [[-6.4, -19.4], [0.4, -19.3], [0.2, -9.4], [-5.8, -9.5]], skinL);
  poly(ctx, [[-6.2, -10.8], [6.0, -10.6], [6.6, -5.6], [-6.6, -5.8]], pal.mid, m.edge, 0.58);
  poly(ctx, [[-6.0, -10.6], [0.2, -10.5], [0.0, -5.8], [-6.3, -5.9]], pal.lit);
  strokeSeg(ctx, -5.6, -18.8, 5.2, -10.4, m.steelShade, 1.5);
  strokeSeg(ctx, 5.6, -18.8, -5.2, -10.4, m.steelShade, 1.5);

  // 标志性并立双首（左头独角铁盔 + 右头双角咆哮，实心双粗颈零浮空！）
  for (const [hx, hy, leftHead] of [[-2.6, -21.8, true], [2.8, -21.6, false]] as const) {
    poly(ctx, [[hx - 1.6, -20.4], [hx + 1.6, -20.2], [hx + 1.8, -18.4], [hx - 1.8, -18.6]], skinD);
    poly(ctx, [
      [hx - 2.2, hy - 1.8], [hx + 2.2, hy - 1.8], [hx + 2.5, hy + 0.8],
      [hx + 1.4, hy + 2.2], [hx - 1.4, hy + 2.2], [hx - 2.4, hy + 0.8],
    ], leftHead ? skinL : skinM, m.edge, 0.56);
    // 獠牙与阵营头带
    poly(ctx, [[hx - 1.0, hy + 1.6], [hx - 1.3, hy + 0.5], [hx - 0.4, hy + 1.5]], m.boneLit);
    poly(ctx, [[hx + 1.1, hy + 1.6], [hx + 1.5, hy + 0.5], [hx + 0.5, hy + 1.5]], m.boneLit);
    if (leftHead) {
      poly(ctx, [[hx - 2.3, hy - 1.0], [hx - 1.8, hy - 3.2], [hx + 1.8, hy - 3.2], [hx + 2.3, hy - 1.0]], m.ironDark, m.edge, 0.46);
      poly(ctx, [[hx - 0.5, hy - 3.0], [hx, hy - 5.4], [hx + 0.6, hy - 3.0]], m.boneLit, m.edge, 0.36);
    } else {
      poly(ctx, [[hx - 2.3, hy - 1.4], [hx + 2.3, hy - 1.4], [hx + 2.3, hy - 0.5], [hx - 2.3, hy - 0.5]], pal.lit);
      poly(ctx, [[hx - 1.8, hy - 1.6], [hx - 3.2, hy - 4.0], [hx - 0.8, hy - 2.0]], m.boneLit, m.edge, 0.36);
      poly(ctx, [[hx + 1.8, hy - 1.6], [hx + 3.2, hy - 4.0], [hx + 0.8, hy - 2.0]], m.boneLit, m.edge, 0.36);
    }
  }

  // 右巨臂扛铁钉攻城大木棒 + 左巨臂抡铁刺重锤（呼应 burst: 2 双段攻击！）
  ctx.save();
  ctx.translate(6.6, -17.6);
  ctx.rotate(swing);
  ctx.translate(-6.6, 17.6);
  poly(ctx, [[5.4, -18.4], [7.8, -17.8], [9.8, -13.2], [7.2, -12.0]], skinL, m.edge, 0.56);
  poly(ctx, [[7.0, -12.2], [9.4, -12.8], [13.8, -26.8], [9.4, -27.8], [6.4, -13.0]], m.woodMid, m.edge, 0.6);
  strokeSeg(ctx, 8.8, -23.4, 12.8, -22.4, m.steelLit, 1.3);
  poly(ctx, [[12.6, -25.0], [14.8, -25.6], [13.2, -23.6]], m.steelLit, m.edge, 0.4);
  ctx.restore();

  ctx.save();
  ctx.translate(-6.6, -17.8);
  ctx.rotate(-swing * 0.78);
  ctx.translate(6.6, 17.8);
  poly(ctx, [[-7.8, -18.4], [-5.4, -18.0], [-7.6, -12.2], [-10.2, -13.2]], skinD, m.edge, 0.56);
  strokeSeg(ctx, -8.8, -12.4, -11.4, -22.6, m.woodDark, 1.65);
  ctx.beginPath();
  ctx.arc(-11.8, -23.8, 3.0, 0, Math.PI * 2);
  ctx.fillStyle = m.steelMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.58;
  ctx.stroke();
  poly(ctx, [[-14.6, -24.2], [-16.4, -24.6], [-14.4, -22.8]], m.steelLit);
  poly(ctx, [[-12.2, -26.6], [-11.8, -28.6], [-10.8, -26.4]], m.steelLit);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   6. 海妖（siren · 200 金 · 水军 / 射程 3 / 拖入深海）
   精致破浪人鱼妖姬（水上双层涟漪无陆环）：
   无缝 S 形腰尾衔接 + 渐变碧鳞鱼尾与珍珠鳞纹 + 透纱腰鳍与脉络双瓣大尾鳍 + 珊瑚金冠海紫长发 + 唤潮涡流
   ========================================================================= */
function paintSiren(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const tailLit = opts.dim ? '#9eb8b8' : '#72f0e0';
  const tailMid = opts.dim ? '#749094' : '#26a6ad';
  const tailDark = opts.dim ? '#4c6266' : '#135466';
  const hairCol = opts.dim ? '#6a607a' : '#4a2878';
  const hairLit = opts.dim ? '#857b99' : '#7348ab';
  const waveCol = opts.dim ? '#b6cdd6' : '#aef4ff';
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 1. 水面双层涟漪与轻涌水雾（水上单位不画陆地圆环）
  ctx.beginPath();
  ctx.ellipse(-1.4, 1.4, 14.8, 4.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(42, 148, 184, 0.26)';
  ctx.fill();
  ctx.strokeStyle = waveCol;
  ctx.lineWidth = 0.85;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-1.0, 1.4, 9.8, 2.8, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(174, 244, 255, 0.55)';
  ctx.lineWidth = 0.65;
  ctx.stroke();

  // 2. 飘逸海紫波浪长发（后层大卷发，柔美层次感）
  ctx.beginPath();
  ctx.moveTo(-1.2, -19.2);
  ctx.bezierCurveTo(-6.6, -18.4, -8.8, -13.6, -7.8, -9.2);
  ctx.quadraticCurveTo(-5.8, -8.8, -6.2, -6.6);
  ctx.quadraticCurveTo(-3.0, -8.4, -2.0, -12.6);
  ctx.quadraticCurveTo(-1.2, -15.4, 1.0, -17.6);
  ctx.closePath();
  ctx.fillStyle = hairCol;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.44;
  ctx.stroke();
  // 发丝高光波浪
  ctx.beginPath();
  ctx.moveTo(-2.4, -17.8);
  ctx.quadraticCurveTo(-6.4, -15.2, -6.0, -10.8);
  ctx.strokeStyle = hairLit;
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // 3. 舒展透纱脉络双瓣人鱼大尾鳍（画于尾柄末端 -11.4, -2.8）
  const finGrad = ctx.createLinearGradient(-10.8, -2.6, -18.2, -4.6);
  finGrad.addColorStop(0, tailLit);
  finGrad.addColorStop(0.55, pal.lit);
  finGrad.addColorStop(1, 'rgba(174, 244, 255, 0.85)');
  ctx.beginPath();
  ctx.moveTo(-10.8, -2.8);
  ctx.quadraticCurveTo(-14.6, -7.6, -18.0, -7.2);
  ctx.quadraticCurveTo(-15.6, -3.6, -14.2, -2.0);
  ctx.quadraticCurveTo(-16.2, 0.0, -17.2, 2.4);
  ctx.quadraticCurveTo(-13.4, 1.8, -10.4, -1.2);
  ctx.closePath();
  ctx.fillStyle = finGrad;
  ctx.fill();
  ctx.strokeStyle = tailDark;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  // 精致尾鳍放射鳍条
  strokeSeg(ctx, -11.0, -2.4, -16.8, -6.4, '#e6ffff', 0.42);
  strokeSeg(ctx, -11.0, -2.2, -15.0, -3.4, '#e6ffff', 0.36);
  strokeSeg(ctx, -10.8, -1.8, -16.2, 1.4, '#e6ffff', 0.42);

  // 4. 无缝衔接腰部的优雅 S 形碧鳞人鱼长尾（从腰线 -2.1,-10.6 .. 2.3,-10.6 平滑过渡，零错位！）
  const tailGrad = ctx.createLinearGradient(3.6, -10.6, -11.2, 1.4);
  tailGrad.addColorStop(0, tailLit);
  tailGrad.addColorStop(0.45, tailMid);
  tailGrad.addColorStop(1, tailDark);
  ctx.beginPath();
  ctx.moveTo(-2.1, -10.6);
  ctx.bezierCurveTo(-2.8, -7.2, 1.2, -5.2, 1.6, -3.2);
  ctx.bezierCurveTo(1.8, -1.6, -4.4, -0.6, -10.8, -2.8);
  ctx.lineTo(-10.4, -1.2);
  ctx.bezierCurveTo(-4.8, 2.4, 4.6, 2.0, 5.4, -2.4);
  ctx.bezierCurveTo(6.0, -5.8, 3.4, -8.2, 2.3, -10.6);
  ctx.closePath();
  ctx.fillStyle = tailGrad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.56;
  ctx.stroke();

  // 细腻珠光鱼鳞弧纹高光
  ctx.strokeStyle = 'rgba(218, 255, 252, 0.72)';
  ctx.lineWidth = 0.46;
  for (const [sx, sy, r] of [
    [2.6, -7.4, 1.2],
    [3.4, -4.6, 1.3],
    [1.8, -1.4, 1.35],
    [-1.4, -0.2, 1.25],
    [-4.8, -0.2, 1.15],
    [-7.8, -1.0, 1.0],
  ] as const) {
    ctx.beginPath();
    ctx.arc(sx, sy, r, -0.5, 1.3);
    ctx.stroke();
  }

  // 破浪白色水花贴绕鱼尾下缘
  ctx.beginPath();
  ctx.moveTo(-7.6, 0.8);
  ctx.quadraticCurveTo(-3.2, 2.6, 2.2, 1.8);
  ctx.quadraticCurveTo(5.6, 1.0, 6.6, -0.6);
  ctx.strokeStyle = '#e8fcff';
  ctx.lineWidth = 0.95;
  ctx.stroke();

  // 5. 柔美上身 + 鎏金贝壳胸衣 + 透纱腰鳍（优雅包裹腰尾衔接处！）
  poly(ctx, [[-2.3, -15.8], [2.3, -15.6], [2.1, -10.5], [-2.1, -10.6]], m.skinLit, m.edge, 0.46);
  // 阵营鎏金贝壳抹胸
  poly(ctx, [[-2.3, -15.2], [0.0, -14.4], [2.3, -15.0], [2.0, -12.8], [0.0, -12.0], [-2.0, -12.8]], pal.mid, m.goldLit, 0.48);
  poly(ctx, [[-2.1, -15.0], [0.0, -14.4], [0.0, -12.2], [-1.9, -12.9]], pal.lit);
  // 左右精致透纱腰鳍 + 珍珠金腰带
  poly(ctx, [[-2.1, -10.8], [-5.2, -9.2], [-3.8, -7.4], [-1.6, -9.4]], pal.lit, m.goldLit, 0.4);
  poly(ctx, [[2.2, -10.8], [5.4, -8.8], [4.0, -7.0], [1.8, -9.4]], pal.mid, m.goldLit, 0.4);
  poly(ctx, [[-2.3, -11.0], [2.3, -10.8], [2.4, -9.8], [0.0, -9.2], [-2.4, -9.8]], m.goldLit, m.edge, 0.4);

  // 6. 纤细脖颈 + 精致面庞 + 珊瑚珍珠鎏金冠 + 垂肩前发
  const hx = 0.2;
  const hy = -18.4;
  poly(ctx, [[hx - 0.65, -17.0], [hx + 0.65, -17.0], [hx + 0.75, -15.4], [hx - 0.75, -15.4]], m.skinShade);
  poly(ctx, [
    [hx - 1.45, hy - 1.4], [hx + 1.45, hy - 1.4], [hx + 1.55, hy + 0.3],
    [hx + 0.65, hy + 1.7], [hx - 0.65, hy + 1.7], [hx - 1.55, hy + 0.3],
  ], m.skinLit, m.edge, 0.44);
  // 刘海与垂肩紫发
  poly(ctx, [
    [hx - 1.8, hy - 0.6], [hx - 1.7, hy - 2.6], [hx + 0.3, hy - 3.0],
    [hx + 1.8, hy - 1.6], [hx + 1.6, hy - 0.6], [hx + 0.4, hy - 1.4],
  ], hairCol, m.edge, 0.42);
  // 珊瑚金冠与中央海珠
  strokeSeg(ctx, hx - 1.2, hy - 2.4, hx - 2.6, hy - 4.8, pal.lit, 0.85);
  strokeSeg(ctx, hx, hy - 2.7, hx, hy - 5.4, m.goldLit, 0.92);
  strokeSeg(ctx, hx + 1.2, hy - 2.4, hx + 2.6, hy - 4.8, pal.lit, 0.85);
  ctx.beginPath();
  ctx.arc(hx, hy - 2.6, 0.72, 0, Math.PI * 2);
  ctx.fillStyle = '#d8ffff';
  ctx.fill();

  // 7. 优雅双臂扬起唤潮 + 多层旋转海潮魔环与飞溅水珠（点题 drag-to-sea）
  const sf = opts.pose?.joints?.front;
  const cast = sf ? sf.aim * 0.2 + sf.release * 0.25 - sf.load * 0.12 : 0;
  poly(ctx, [[-2.2, -15.2], [-3.4, -14.8], [-5.8, -12.6], [-4.8, -11.6]], m.skinLit, m.edge, 0.42);
  ctx.save();
  ctx.translate(2.6, -14.8);
  ctx.rotate(cast);
  ctx.translate(-2.6, 14.8);
  poly(ctx, [[2.0, -15.2], [3.2, -14.8], [6.4, -14.0], [5.8, -12.8]], m.skinLit, m.edge, 0.42);
  // 双层螺旋潮汐光环
  const ringRot = opts.idle ? Math.sin(opts.idle.wheel * 2.2) * 0.25 : 0;
  ctx.beginPath();
  ctx.ellipse(9.4, -14.0, 3.8, 2.2, -0.28 + ringRot, 0, Math.PI * 2);
  ctx.strokeStyle = waveCol;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(9.4, -14.0, 2.1, 1.15, 0.35 - ringRot, 0, Math.PI * 2);
  ctx.strokeStyle = tailLit;
  ctx.lineWidth = 0.85;
  ctx.stroke();
  magicGlow(ctx, opts, 9.4, -14.0, 3.4, waveCol, 0.7);
  ctx.beginPath();
  ctx.arc(9.4, -14.0, 0.9, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  // 悬浮水珠微光
  ctx.fillStyle = waveCol;
  for (const [dx, dy, dr] of [[6.2, -16.8, 0.55], [12.8, -15.8, 0.65], [11.6, -11.2, 0.5]] as const) {
    ctx.beginPath();
    ctx.arc(dx, dy, dr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.restore();
}

/* =========================================================================
   7. 元素召唤师（elementalist · 280 金 · 召唤四大元素）
   深靛金边礼仪长袍 + 环绕周身的火/水/土/风四枚悬浮元素宝珠 + 四叉元素晶杖
   ========================================================================= */
function paintElementalist(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const orbFire = opts.dim ? '#c79878' : '#ff7726';
  const orbWater = opts.dim ? '#8aaec0' : '#40c8ff';
  const orbEarth = opts.dim ? '#b3a378' : '#e0a938';
  const orbAir = opts.dim ? '#c5d4d6' : '#dffbff';
  const f = opts.pose?.joints?.front;
  const cast = f ? f.aim * 0.2 + f.release * 0.24 - f.load * 0.12 : 0;
  const ph = flapPhase(opts, 3.2, 0.4);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.2, 0.8, 7.2, 2.6);

  // 底部淡青召唤法阵圈
  ctx.beginPath();
  ctx.ellipse(0.4, 0.8, 8.2, 2.7, 0, 0, Math.PI * 2);
  ctx.strokeStyle = opts.dim ? 'rgba(130, 175, 190, 0.45)' : 'rgba(104, 214, 255, 0.62)';
  ctx.lineWidth = 0.78;
  ctx.stroke();

  ctx.save();
  breathe(ctx, opts.idle);
  if (opts.march) ctx.rotate(Math.sin(opts.march.front.phase) * 0.05 * opts.march.front.weight);

  // 深靛鎏金双层元素长袍
  poly(ctx, [[-3.6, -16.0], [3.4, -15.8], [5.4, -0.2], [-5.4, -0.2]], m.purpleDark, m.edge, 0.58);
  poly(ctx, [[-3.4, -15.8], [0.4, -15.7], [0.2, -0.4], [-4.9, -0.4]], m.purpleMid);
  poly(ctx, [[-1.7, -15.8], [1.7, -15.8], [2.4, -0.4], [-2.4, -0.4]], pal.mid, m.goldLit, 0.48);
  poly(ctx, [[-4.8, -16.4], [4.6, -16.2], [5.2, -12.4], [2.4, -11.2], [-2.4, -11.4], [-5.2, -12.6]], pal.mid, m.goldLit, 0.54);

  // 实心高领 + 学者头颅 + 鎏金星月额冠
  const hx = 0.0;
  const hy = -18.4;
  drawFaceNeck(ctx, m, hx, hy);
  poly(ctx, [[hx - 2.3, hy - 0.8], [hx - 2.0, hy - 3.2], [hx + 0.1, hy - 3.8], [hx + 2.2, hy - 3.0], [hx + 2.2, hy - 0.8]], m.purpleDark, m.goldLit, 0.48);
  poly(ctx, [[hx - 1.2, hy - 3.4], [hx, hy - 5.2], [hx + 1.2, hy - 3.4]], m.goldLit);

  // 四枚对称悬浮元素晶球（左火/水，右土/风，一眼认出元素召唤师！）
  let oi = 0;
  for (const [ox, oy, col] of [
    [-8.2, -19.2, orbFire],
    [-6.2, -23.4, orbWater],
    [6.4, -23.4, orbAir],
    [-7.8, -13.6, orbEarth],
  ] as const) {
    const dy = Math.sin(ph + oi * 1.55) * 1.25;
    oi++;
    ctx.beginPath();
    ctx.arc(ox, oy + dy, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fill();
    magicGlow(ctx, opts, ox, oy + dy, 2.6, col, oi);
    ctx.beginPath();
    ctx.arc(ox, oy + dy, 1.35, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.38;
    ctx.stroke();
  }

  // 右臂握四叉元素圣杖 + 左臂抬起导引元素球
  const sx = 6.2;
  ctx.save();
  ctx.translate(3.4, -13.6);
  ctx.rotate(cast);
  ctx.translate(-3.4, 13.6);
  strokeSeg(ctx, sx - 0.5, 0.2, sx + 0.3, -21.8, m.edge, 2.05);
  strokeSeg(ctx, sx - 0.5, 0.2, sx + 0.3, -21.8, m.goldMid, 1.15);
  strokeSeg(ctx, sx - 2.0, -23.4, sx + 0.3, -21.0, m.goldLit, 0.85);
  strokeSeg(ctx, sx + 2.6, -23.4, sx + 0.3, -21.0, m.goldLit, 0.85);
  magicGlow(ctx, opts, sx + 0.3, -23.4, 3.8, orbWater, 0.5);
  ctx.beginPath();
  ctx.arc(sx + 0.3, -23.4, 1.8, 0, Math.PI * 2);
  ctx.fillStyle = orbWater;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.42;
  ctx.stroke();
  poly(ctx, [[2.6, -15.0], [4.2, -14.6], [6.2, -12.0], [5.0, -11.2], [2.4, -13.6]], pal.lit, m.edge, 0.46);
  ctx.restore();
  poly(ctx, [[-4.2, -15.0], [-2.6, -14.8], [-5.4, -13.4], [-6.4, -14.4]], pal.mid, m.edge, 0.46);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   8. 吸血鬼（vampire · 235 金 · 空 / 吸血）
   暗夜贵族吸血鬼领主：左右严格对称黑红蝠翼 + 高立绯红内衬礼服披风 + 苍白红眸贵族 + 血色细剑与血珠
   ========================================================================= */
function drawVampireWing(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, m: FantasyEra2Mat, side: -1 | 1, w: WingKinematics): void {
  const s = side === -1 ? 1.0 : 0.93;
  const ox = side * 2.2;
  const oy = -14.8;
  const wx = side * 5.2 * s;
  const wy = -26.4;
  const tx = side * 16.4 * s;
  const ty = -21.8;
  const p = (x: number, y: number): [number, number] => frontWingPt(ox, oy, x, y, side, w, 17, 1.05);

  ctx.beginPath();
  ctx.moveTo(...p(ox, oy));
  ctx.lineTo(...p(side * 6.0 * s, -20.8));
  ctx.lineTo(...p(wx, wy));
  ctx.quadraticCurveTo(...p((wx + tx) * 0.5, wy - 0.8), ...p(tx, ty));
  ctx.quadraticCurveTo(...p(tx - side * 2.8 * s, ty + 3.8), ...p(tx - side * 2.6 * s, ty + 6.4));
  ctx.quadraticCurveTo(...p(tx - side * 6.2 * s, ty + 6.0), ...p(tx - side * 6.6 * s, ty + 8.8));
  ctx.quadraticCurveTo(...p(ox + side * 2.6 * s, oy - 0.2), ...p(ox + side * 0.4, oy + 1.2));
  ctx.closePath();
  ctx.fillStyle = side === -1 ? '#3b242c' : '#26151c';
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  const pw = p(wx, wy);
  const pt1 = p(tx - side * 0.4, ty + 0.4);
  const pt2 = p(tx - side * 2.8 * s, ty + 6.0);
  strokeSeg(ctx, pw[0], pw[1], pt1[0], pt1[1], side === -1 ? pal.lit : pal.mid, 0.72);
  strokeSeg(ctx, pw[0], pw[1], pt2[0], pt2[1], m.edgeSoft, 0.52);
}

function paintVampire(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const pale = opts.dim ? '#c8c4c2' : '#ebe4e0';
  const blood = opts.dim ? '#a66d6d' : '#e62e42';
  const f = opts.pose?.joints?.front;
  const w = wingStroke(opts, 3.6, 0.9, 1.0);
  const slash = f ? f.strike * 1.08 - f.load * 0.48 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.8, sy, 9.4 * w.shadowScale, 3.2 * w.shadowScale, opts.airborne ? 0.22 : 0.34);

  ctx.save();
  ctx.translate(f ? (f.strike - f.load) * 2.8 : 0, w.lift);
  ctx.rotate((f ? (f.strike - f.load) * 0.12 : 0) + w.pitch * 0.75);

  // 1. 背后左右严格对称展开的黑红蝠翼（三段关节收折 + 翼尖鞭甩）
  drawVampireWing(ctx, pal, m, 1, w);
  drawVampireWing(ctx, pal, m, -1, w);
  if (w.gust > 0.1) drawWingGust(ctx, 0, -10.8, 10.8, 2.4, w.gust * 0.85, 'rgba(235, 110, 128, 0.65)');

  // 2. 高立绯红内衬贵族礼服大披风
  poly(ctx, [[-4.8, -19.8], [-2.2, -16.8], [2.2, -16.8], [4.8, -19.8], [6.0, -5.6], [-6.0, -5.8]], '#211820', m.edge, 0.52);
  poly(ctx, [[-4.2, -19.0], [4.2, -19.0], [3.6, -14.8], [-3.6, -15.0]], pal.mid);

  // 3. 修长掠空暗礼服双腿（无缝连至燕尾服腰摆）
  poly(ctx, [[-2.0, -10.2], [-0.4, -10.2], [-2.0, -3.4], [-3.2, -3.8]], m.ironDark, m.edge, 0.46);
  poly(ctx, [[0.4, -10.2], [2.0, -10.0], [2.8, -3.2], [1.4, -3.2]], '#261e26', m.edge, 0.46);

  // 4. 贵族黑金礼服甲衣与阵营领结绶带
  poly(ctx, [[-2.8, -10.8], [2.8, -10.6], [3.4, -6.8], [-3.4, -7.0]], '#261e26', m.goldMid, 0.46);
  poly(ctx, [[-2.6, -16.6], [2.6, -16.4], [2.4, -10.2], [-2.5, -10.4]], '#2b2029', m.edge, 0.52);
  poly(ctx, [[-1.0, -16.2], [1.0, -16.2], [0.8, -10.6], [-0.9, -10.6]], pal.lit);

  // 5. 实心脖颈 + 苍白贵族俊面 + 背头黑发与猩红双眸
  const hx = 0.2;
  const hy = -18.8;
  poly(ctx, [[hx - 0.8, -17.4], [hx + 0.8, -17.4], [hx + 0.9, -16.0], [hx - 0.9, -16.0]], pale);
  poly(ctx, [
    [hx - 1.5, hy - 1.4], [hx + 1.5, hy - 1.4], [hx + 1.6, hy + 0.4],
    [hx + 0.7, hy + 1.9], [hx - 0.8, hy + 1.9], [hx - 1.6, hy + 0.4],
  ], pale, m.edge, 0.48);
  poly(ctx, [[hx - 1.8, hy - 0.8], [hx - 1.6, hy - 2.8], [hx + 0.2, hy - 2.2], [hx + 1.7, hy - 2.8], [hx + 1.8, hy - 0.8], [hx, hy - 1.4]], '#18141a');
  ctx.fillStyle = blood;
  ctx.fillRect(hx - 0.9, hy - 0.3, 0.7, 0.55);
  ctx.fillRect(hx + 0.45, hy - 0.3, 0.7, 0.55);

  // 6. 右臂持血光细剑 + 左臂托悬浮吸血红珠
  ctx.save();
  ctx.translate(2.8, -15.0);
  ctx.rotate(slash);
  ctx.translate(-2.8, 15.0);
  poly(ctx, [[1.8, -15.6], [3.2, -15.2], [5.8, -13.0], [4.6, -12.0]], '#2b2029', m.edge, 0.44);
  strokeSeg(ctx, 4.4, -11.8, 12.6, -18.4, m.edge, 1.55);
  strokeSeg(ctx, 4.4, -11.8, 12.6, -18.4, blood, 0.78);
  strokeSeg(ctx, 3.8, -13.4, 5.8, -11.0, m.goldLit, 0.9);
  ctx.restore();

  poly(ctx, [[-3.4, -15.4], [-2.0, -15.2], [-5.2, -12.8], [-6.2, -13.8]], '#211820', m.edge, 0.44);
  ctx.beginPath();
  ctx.arc(-6.4, -14.8, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(230, 46, 66, 0.32)';
  ctx.fill();
  magicGlow(ctx, opts, -6.4, -14.8, 3.0, blood, 1.6);
  ctx.beginPath();
  ctx.arc(-6.4, -14.8, 1.15, 0, Math.PI * 2);
  ctx.fillStyle = blood;
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   9. 机关傀儡（clockwork-golem · 245 金 · 9甲 / 机械 / 盾墙）
   西幻奥术发条魔像（矮人/圣殿齿轮重铠风格，告别现代方块机器人！）：
   背后旋转古铜巨齿轮日轮 + 哥特棱面古铜重胸甲与镂空奥术齿轮炉心 + 矮人假面冠盔 + 齿轮重钉锤与哥特纹章塔盾
   ========================================================================= */
function drawClockworkCog(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rOuter: number,
  rInner: number,
  teeth: number,
  fill: string,
  edge: string,
  angle = 0,
): void {
  ctx.beginPath();
  for (let i = 0; i < teeth * 2; i++) {
    const ang = (i * Math.PI) / teeth + angle;
    const r = i % 2 === 0 ? rOuter : rInner;
    const px = cx + Math.cos(ang) * r;
    const py = cy + Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 0.45;
  ctx.stroke();
}

function paintClockworkGolem(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const bronzeLit = opts.dim ? '#c2b08d' : '#dfb668';
  const bronzeMid = opts.dim ? '#9c8b6d' : '#b5873e';
  const bronzeDark = opts.dim ? '#6e624e' : '#735121';
  const runeCore = opts.dim ? '#b5d0d4' : '#6cf2ff';
  const f = opts.pose?.joints?.front;
  const swing = f ? f.strike * 1.14 - f.load * 0.52 : 0;
  const step = opts.march ? Math.sin(opts.march.front.phase) * opts.march.front.weight : 0;
  const cogAngle = opts.idle
    ? opts.idle.wheel * 0.9
    : opts.march
      ? opts.march.travel * 0.14
      : opts.combat
        ? opts.combat.elapsed * 0.004
        : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.0, 1.1, 9.8, 3.6, 0.34);

  // 2. 厚重哥特铰接胫甲双腿 + 尖棱护膝 + 古铜重靴
  ctx.save();
  ctx.translate(-3.0, -10.2);
  ctx.rotate(step * 0.22);
  ctx.translate(3.0, 10.2);
  poly(ctx, [[-4.6, -10.2], [-1.2, -10.2], [-1.8, -0.4], [-5.2, -0.4]], bronzeDark, m.edge, 0.56);
  poly(ctx, [[-3.4, -7.2], [-1.8, -5.6], [-3.4, -3.6], [-5.0, -5.6]], bronzeLit, m.edge, 0.44);
  poly(ctx, [[-5.6, -2.0], [-1.4, -2.0], [-1.2, 1.0], [-5.8, 1.0]], m.ironDark, bronzeLit, 0.48);
  ctx.restore();
  ctx.save();
  ctx.translate(3.0, -10.1);
  ctx.rotate(-step * 0.22);
  ctx.translate(-3.0, 10.1);
  poly(ctx, [[1.2, -10.2], [4.6, -10.0], [5.2, -0.2], [1.8, -0.2]], bronzeMid, m.edge, 0.56);
  poly(ctx, [[3.4, -7.2], [5.0, -5.4], [3.4, -3.4], [1.8, -5.4]], bronzeLit, m.edge, 0.44);
  poly(ctx, [[1.4, -2.0], [5.6, -2.0], [5.8, 1.0], [1.2, 1.0]], m.steelMid, bronzeLit, 0.48);
  ctx.restore();

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.08);

  // 1. 背后高耸的西幻圣殿古铜巨齿轮日轮（随时间持续旋转！）
  drawClockworkCog(ctx, 0.0, -20.2, 7.6, 5.9, 10, bronzeMid, m.edge, cogAngle);
  ctx.beginPath();
  ctx.arc(0.0, -20.2, 4.1, 0, Math.PI * 2);
  ctx.fillStyle = '#241e18';
  ctx.fill();
  ctx.strokeStyle = bronzeLit;
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // 3. 阵营鎏金哥特裙甲（垂落于收窄的发条腰部下方）
  poly(ctx, [[-4.4, -11.2], [4.4, -11.0], [5.2, -6.4], [0.0, -5.2], [-5.2, -6.4]], pal.mid, bronzeLit, 0.56);
  poly(ctx, [[-4.0, -11.0], [0.0, -10.9], [0.0, -5.4], [-4.8, -6.6]], pal.lit);

  // 4. 倒梯形雕塑感哥特古铜胸甲（宽肩收腰，非方盒！）+ 拱窗露齿奥术发条炉心
  poly(ctx, [
    [-6.6, -19.8], [0.0, -21.2], [6.6, -19.6], [4.6, -10.4], [-4.6, -10.6],
  ], bronzeMid, m.edge, 0.64);
  poly(ctx, [
    [-6.2, -19.5], [0.0, -20.8], [0.2, -10.6], [-4.3, -10.7],
  ], bronzeLit);
  // 哥特尖拱胸窗与咬合发光奥术齿轮炉心
  poly(ctx, [[-2.8, -16.8], [0.0, -19.0], [2.8, -16.8], [2.4, -12.2], [-2.4, -12.2]], '#1e1915', bronzeLit, 0.62);
  drawClockworkCog(ctx, 0.0, -15.2, 2.2, 1.6, 7, bronzeLit, m.edge, -cogAngle * 1.8);
  ctx.beginPath();
  ctx.arc(0.0, -15.2, 1.15, 0, Math.PI * 2);
  ctx.fillStyle = runeCore;
  ctx.fill();
  magicGlow(ctx, opts, 0.0, -15.2, 2.8, runeCore, 0.3);
  // 雕塑翼棱重肩甲（西幻魔像厚重气场）
  poly(ctx, [[-8.4, -19.6], [-4.0, -21.2], [-3.8, -16.2], [-7.8, -16.6]], bronzeLit, m.edge, 0.54);
  poly(ctx, [[4.0, -21.0], [8.4, -19.4], [7.8, -16.4], [3.8, -16.2]], bronzeMid, m.edge, 0.54);

  // 5. 矮人/圣殿假面古铜冠盔（尖脊冠 + 幽蓝符文目缝 + 铜纹须甲）
  poly(ctx, [[-1.8, -21.4], [1.8, -21.4], [2.2, -20.0], [-2.2, -20.0]], bronzeDark);
  poly(ctx, [
    [-2.4, -23.8], [0.0, -26.0], [2.4, -23.8], [2.6, -20.8], [0.0, -19.4], [-2.6, -20.8],
  ], bronzeLit, m.edge, 0.56);
  // 符文发光眼缝与青铜胡须面甲纹
  ctx.fillStyle = runeCore;
  ctx.fillRect(-1.5, -22.6, 3.0, 0.8);
  strokeSeg(ctx, -1.0, -21.2, -0.6, -19.8, bronzeDark, 0.55);
  strokeSeg(ctx, 0.0, -21.2, 0.0, -19.6, bronzeDark, 0.55);
  strokeSeg(ctx, 1.0, -21.2, 0.6, -19.8, bronzeDark, 0.55);

  // 6. 右臂：齿轮肘关节 + 哥特棱瓣古铜重钉锤；左臂：尖底哥特纹章塔盾
  ctx.save();
  ctx.translate(6.6, -17.6);
  ctx.rotate(swing);
  ctx.translate(-6.6, 17.6);
  poly(ctx, [[5.4, -18.2], [7.8, -17.6], [9.6, -11.4], [6.8, -10.8]], bronzeMid, m.edge, 0.52);
  drawClockworkCog(ctx, 7.6, -14.6, 1.8, 1.3, 6, bronzeLit, m.edge, cogAngle * 2.2);
  // 古铜重战锤
  strokeSeg(ctx, 8.2, -11.2, 11.4, -22.4, m.ironDark, 1.8);
  poly(ctx, [[9.0, -22.6], [11.8, -25.4], [14.4, -22.0], [11.4, -19.4]], bronzeLit, m.edge, 0.52);
  poly(ctx, [[10.4, -22.4], [11.8, -23.8], [13.0, -22.2], [11.6, -20.8]], runeCore);
  ctx.restore();

  // 左侧尖底哥特圣殿重盾（嵌入阵营珐琅与金齿轮徽）
  poly(ctx, [[-8.0, -17.6], [-5.4, -17.4], [-6.6, -11.2], [-8.8, -11.8]], bronzeDark, m.edge, 0.5);
  poly(ctx, [[-10.4, -16.8], [-4.8, -16.6], [-5.2, -9.2], [-7.6, -5.6], [-10.0, -9.4]], bronzeMid, bronzeLit, 0.85);
  poly(ctx, [[-9.4, -15.4], [-5.8, -15.2], [-6.2, -9.6], [-7.6, -7.2], [-9.0, -9.8]], pal.mid);
  drawClockworkCog(ctx, -7.6, -11.8, 1.65, 1.15, 6, bronzeLit, m.edge, -cogAngle * 1.4);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   10. 九头蛇（hydra · 360 金 · 115血 / 强再生 / 攻城大师）
   远古沼泽多头凶兽（彻底告别椭圆身与直棍颈！）：
   前高后低肌肉伏击巨躯 + 叠层背棘与阵营肩颈鳞甲 + 四只屈膝利爪强腿 + 甩卷长棘尾 + 5 条高低错落 S 形狂舞噬咬蛇龙首
   ========================================================================= */
function drawHydraHead(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  hx: number,
  hy: number,
  dir: -1 | 1,
  neckCol: string,
  bellyCol: string,
  frillCol: string,
  eyeCol: string,
  edge: string,
): void {
  // 1. 粗壮有机 S 形蛇颈（主颈 + 内侧腹鳞高光）
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.bezierCurveTo(c1x, c1y, c2x, c2y, hx, hy);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 3.6;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = neckCol;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // 颈腹浅黄鳞纹
  ctx.beginPath();
  ctx.moveTo(bx + dir * 0.6, by + 0.5);
  ctx.bezierCurveTo(c1x + dir * 0.5, c1y + 0.5, c2x + dir * 0.4, c2y + 0.4, hx + dir * 0.2, hy + 0.6);
  ctx.strokeStyle = bellyCol;
  ctx.lineWidth = 0.72;
  ctx.stroke();

  // 2. 脑后阵营尖棘颈鳍（张开威慑！）
  poly(
    ctx,
    [
      [hx - dir * 1.2, hy - 1.4],
      [hx - dir * 4.2, hy - 3.8],
      [hx - dir * 2.4, hy - 0.8],
      [hx - dir * 4.0, hy + 0.6],
      [hx - dir * 1.0, hy + 0.8],
    ],
    frillCol,
    edge,
    0.36,
  );

  // 3. 凶悍棱角毒龙上颌 + 大张咆哮下颌 + 白森森獠牙 + 分叉红信
  poly(
    ctx,
    [
      [hx - dir * 1.8, hy - 1.6],
      [hx + dir * 1.6, hy - 2.2],
      [hx + dir * 4.8, hy - 0.4],
      [hx + dir * 3.8, hy + 0.8],
      [hx - dir * 1.0, hy + 0.4],
    ],
    neckCol,
    edge,
    0.46,
  );
  poly(
    ctx,
    [
      [hx - dir * 0.8, hy + 0.4],
      [hx + dir * 3.8, hy + 1.8],
      [hx + dir * 2.6, hy + 2.7],
      [hx - dir * 1.4, hy + 1.5],
    ],
    edge,
    edge,
    0.34,
  );
  // 白獠牙
  poly(ctx, [[hx + dir * 2.2, hy + 0.4], [hx + dir * 2.8, hy + 1.6], [hx + dir * 3.2, hy + 0.4]], '#ffffff');
  // 吐出分叉猩红蛇信
  strokeSeg(ctx, hx + dir * 3.6, hy + 1.0, hx + dir * 5.8, hy + 1.5, '#ff3a3a', 0.55);
  strokeSeg(ctx, hx + dir * 5.6, hy + 1.4, hx + dir * 6.8, hy + 0.8, '#ff3a3a', 0.45);
  strokeSeg(ctx, hx + dir * 5.6, hy + 1.5, hx + dir * 6.7, hy + 2.2, '#ff3a3a', 0.45);
  // 凶狠金眸
  poly(ctx, [[hx + dir * 0.6, hy - 1.2], [hx + dir * 2.1, hy - 0.8], [hx + dir * 1.2, hy - 0.3]], eyeCol);
}

function paintHydra(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const hLit = opts.dim ? '#96ab9b' : '#52b878';
  const hMid = opts.dim ? '#718576' : '#2a8552';
  const hDark = opts.dim ? '#4a594e' : '#164d30';
  const belly = opts.dim ? '#c2bc9e' : '#dfd494';
  const eyeGold = opts.dim ? '#d1c18e' : '#ffe44d';
  const clawCol = opts.dim ? '#c2baa6' : '#ebe2c8';
  const f = opts.pose?.joints?.front;
  const ph = flapPhase(opts, 3.4, 0.5);
  const lunge = f ? (f.strike - f.load) * 4.2 : 0;
  const step = opts.march ? Math.sin(opts.march.front.phase) * opts.march.front.weight : 0;
  const s1 = Math.sin(ph) * 1.4;
  const s2 = Math.sin(ph + 1.3) * 1.6;
  const s3 = Math.sin(ph + 2.6) * 1.5;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 0.4, 1.6, 14.8, 5.2, 0.36);

  ctx.save();
  breathe(ctx, opts.idle);
  ctx.translate(0, -Math.abs(step) * 0.7);

  // 1. 远侧两条蛇颈（后景深度，错落盘绕）
  drawHydraHead(ctx, -2.0, -11.6, -8.8, -14.8, -6.2, -22.0, -10.8 + s1, -24.8 + s2 * 0.6, -1, hDark, belly, pal.shade, eyeGold, m.edge);
  drawHydraHead(ctx, 4.2, -12.8, 7.6, -18.8, 12.6, -20.2, 13.6 + s2 + lunge, -24.4 + s1 * 0.5, 1, hMid, belly, pal.mid, eyeGold, m.edge);

  // 2. 粗长甩卷锯齿鳄龙尾（S 形猛甩上扬，充满动感！）
  ctx.save();
  ctx.translate(-7.6, -9.2);
  ctx.rotate(Math.sin(ph * 0.8) * 0.1);
  ctx.translate(7.6, 9.2);
  ctx.beginPath();
  ctx.moveTo(-7.6, -8.8);
  ctx.quadraticCurveTo(-15.6, -3.4, -20.6, -7.0);
  ctx.quadraticCurveTo(-23.0, -9.2, -21.2, -13.0);
  ctx.quadraticCurveTo(-19.2, -9.4, -15.4, -7.8);
  ctx.quadraticCurveTo(-11.4, -6.6, -6.4, -10.6);
  ctx.closePath();
  ctx.fillStyle = hDark;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.58;
  ctx.stroke();
  for (const [sx, sy] of [[-12.0, -6.8], [-16.2, -6.6], [-19.8, -8.4]] as const) {
    poly(ctx, [[sx, sy], [sx - 1.8, sy - 2.4], [sx + 1.0, sy - 0.6]], pal.mid, m.edge, 0.34);
  }
  ctx.restore();

  // 3. 远侧屈膝扑击后爪与前爪
  ctx.save();
  ctx.translate(-6.8, -7.0);
  ctx.rotate(step * 0.25);
  ctx.translate(6.8, 7.0);
  poly(ctx, [[-8.6, -7.2], [-5.2, -6.8], [-7.4, -2.8], [-10.2, -0.4], [-11.8, -1.0], [-9.2, -4.4]], hDark, m.edge, 0.5);
  ctx.restore();
  ctx.save();
  ctx.translate(5.6, -7.6);
  ctx.rotate(-step * 0.25);
  ctx.translate(-5.6, 7.6);
  poly(ctx, [[4.0, -8.0], [7.2, -7.4], [10.4, -3.6], [11.8, -0.4], [9.6, -0.2], [8.0, -3.4], [5.2, -5.2]], hDark, m.edge, 0.5);
  ctx.restore();

  // 4. 前高后低的肌肉伏击巨兽身躯（雕塑多边形块面，彻底告别椭圆！）
  poly(ctx, [
    [-9.2, -9.6], [-4.2, -13.2], [3.6, -14.2], [7.8, -11.4],
    [7.4, -6.2], [2.4, -4.8], [-6.4, -5.4], [-9.6, -7.2],
  ], hMid, m.edge, 0.68);
  // 受光肩背厚鳞块面
  poly(ctx, [
    [-8.6, -9.4], [-4.0, -12.8], [3.4, -13.6], [6.6, -11.2], [4.2, -8.6], [-7.6, -7.8],
  ], hLit);
  // 淡黄分节鳄腹鳞
  poly(ctx, [[-5.6, -6.8], [5.8, -7.0], [5.2, -5.2], [-5.2, -5.4]], belly);
  strokeSeg(ctx, -2.2, -6.8, -2.0, -5.4, hDark, 0.5);
  strokeSeg(ctx, 1.4, -6.8, 1.6, -5.2, hDark, 0.5);
  // 阵营战纹背脊鳞棘（自然融入兽躯，非马鞍！）
  poly(ctx, [[-5.6, -12.2], [-2.2, -14.8], [1.2, -13.6], [-2.0, -10.4]], pal.mid, m.goldLit, 0.52);
  poly(ctx, [[0.8, -13.8], [4.6, -14.6], [6.2, -11.6], [2.0, -10.8]], pal.lit, m.goldLit, 0.52);

  // 5. 近侧屈膝肌肉巨腿与张开利爪（抓地蓄势扑击！）
  ctx.save();
  ctx.translate(-5.4, -7.6);
  ctx.rotate(-step * 0.25);
  ctx.translate(5.4, 7.6);
  poly(ctx, [[-7.4, -8.0], [-3.2, -7.2], [-4.2, -3.2], [-6.8, 1.2], [-9.4, 1.0], [-6.6, -3.2], [-8.4, -5.4]], hLit, m.edge, 0.56);
  for (const [cx, cy] of [[-7.8, 1.2], [-6.2, 1.4]] as const) {
    poly(ctx, [[cx, cy - 0.5], [cx + 2.2, cy + 0.6], [cx - 0.4, cy + 0.8]], clawCol, m.edge, 0.34);
  }
  ctx.restore();
  ctx.save();
  ctx.translate(5.2, -8.2);
  ctx.rotate(step * 0.25);
  ctx.translate(-5.2, 8.2);
  poly(ctx, [[3.2, -8.6], [7.2, -7.8], [9.6, -3.2], [8.8, 1.4], [6.2, 1.4], [6.8, -2.8], [3.6, -5.2]], hLit, m.edge, 0.56);
  for (const [cx, cy] of [[7.4, 1.4], [9.0, 1.2]] as const) {
    poly(ctx, [[cx, cy - 0.5], [cx + 2.2, cy + 0.6], [cx - 0.4, cy + 0.8]], clawCol, m.edge, 0.34);
  }
  ctx.restore();

  // 6. 前景三条错落狂舞的 S 形蛇龙首（中主首高昂 + 左前低扑 + 右前贴地突咬！）
  drawHydraHead(ctx, -1.2, -12.0, -7.2, -12.6, -10.8, -15.2, -13.0 + s3, -16.8 + s1 * 0.5, -1, hMid, belly, pal.lit, eyeGold, m.edge);
  drawHydraHead(ctx, 1.8, -13.4, -3.2, -20.4, 5.4, -24.4, 1.6 + s1 + lunge * 0.85, -29.8 + s3 * 0.6, 1, hLit, belly, pal.lit, eyeGold, m.edge);
  drawHydraHead(ctx, 5.6, -10.8, 9.8, -14.8, 12.6, -12.6, 15.6 + s2 + lunge * 1.15, -15.4 + s2 * 0.5, 1, hLit, belly, pal.lit, eyeGold, m.edge);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   11. 不死鸟（phoenix · 480 金 · 时代 4 英雄 · 空 / 重生 / 烈焰俯冲）
   凌空斜掠传说神鸟凤凰（精修版）：
   - 透视严格成对的舒展弧形烈焰双翼（双翼共享同构弧线与 5 根流线弯曲飞羽，远翼高扬于背上方且完全让开头首）
   - 纤细优雅 S 形天鹅/神隼长颈 + 锐利鹰首钩喙 + 顺风后掠的流线火焰凤冠
   - 雕塑羽毛腿与勾弯金色猛禽双利爪（描边实心，告别草率线条）
   - 三道翻飞流火长尾翎与余烬星火
   ========================================================================= */
function drawSoaringPhoenixWing(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyEra2Mat,
  opts: {
    ox: number;
    oy: number;
    scaleX: number;
    scaleY: number;
    rot: number;
    far: boolean;
    w: WingKinematics;
    f0: string;
    f1: string;
    f2: string;
    f3: string;
  },
): void {
  const { ox, oy, scaleX, scaleY, rot, far, w, f0, f1, f2, f3 } = opts;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.rotate(rot);
  ctx.scale(scaleX, scaleY);

  // 三段关节流火神鸟飞翼（高举收拢 -> 展翼破风 -> 大弧下扫过腹，5 根流线飞羽逐级鞭甩！）
  const p = (x: number, y: number): [number, number] => sideWingPt(0, 0, x, y, w, 26, far ? 0.88 : 1.04);
  const splay = w.animated ? w.spread * (far ? 0.85 : 1.15) : 0;

  const g0 = p(0, 0);
  const g1 = p(-24, -14);
  const grad = ctx.createLinearGradient(g0[0], g0[1], g1[0], g1[1]);
  grad.addColorStop(0, far ? f1 : f0);
  grad.addColorStop(0.35, far ? f2 : f1);
  grad.addColorStop(0.72, f2);
  grad.addColorStop(1, f3);

  ctx.beginPath();
  ctx.moveTo(...p(0, 0));
  // 舒展优雅的弓形翼骨前缘
  ctx.bezierCurveTo(...p(-5.5, -10.5), ...p(-14.0, -16.5 - Math.max(0, splay) * 0.9), ...p(-24.5, -14.8));
  // 5 根修长流线弯曲初级飞羽（下拍外展张开、上抬收拢贴合）
  ctx.quadraticCurveTo(...p(-22.2, -11.4), ...p(-17.8, -10.4));
  ctx.quadraticCurveTo(...p(-21.2, -9.2 + splay * 0.4), ...p(-23.0, -7.0 + splay * 0.7));
  ctx.quadraticCurveTo(...p(-19.2, -5.6), ...p(-15.2, -5.8));
  ctx.quadraticCurveTo(...p(-18.2, -4.0 + splay * 0.4), ...p(-19.2, -1.8 + splay * 0.7));
  ctx.quadraticCurveTo(...p(-15.2, -1.4), ...p(-11.8, -2.4));
  ctx.quadraticCurveTo(...p(-14.0, -0.4 + splay * 0.3), ...p(-14.2, 1.4 + splay * 0.5));
  ctx.quadraticCurveTo(...p(-9.6, 1.4), ...p(-6.2, 0.2));
  ctx.quadraticCurveTo(...p(-3.2, 1.4), ...p(-0.4, 1.6));
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = far ? 0.56 : 0.52;
  ctx.stroke();

  // 中层流金次级覆羽（顺三段关节弧线柔和贴合）
  ctx.beginPath();
  ctx.moveTo(...p(-0.4, -0.2));
  ctx.bezierCurveTo(...p(-5.8, -8.8), ...p(-13.0, -12.6), ...p(-18.8, -11.4));
  ctx.quadraticCurveTo(...p(-14.0, -6.4), ...p(-10.2, -5.0));
  ctx.quadraticCurveTo(...p(-11.4, -2.6), ...p(-7.2, -2.0));
  ctx.quadraticCurveTo(...p(-3.6, -0.2), ...p(-0.4, 1.0));
  ctx.closePath();
  ctx.fillStyle = far ? f2 : f1;
  ctx.fill();

  // 翼肩阵营色饰羽
  ctx.beginPath();
  ctx.moveTo(...p(-0.2, -0.4));
  ctx.quadraticCurveTo(...p(-4.8, -6.6), ...p(-11.4, -9.4));
  ctx.quadraticCurveTo(...p(-7.2, -4.6), ...p(-0.6, 0.6));
  ctx.closePath();
  ctx.fillStyle = far ? pal.mid : pal.lit;
  ctx.fill();

  // 翼前缘炽白流光羽脊
  ctx.beginPath();
  ctx.moveTo(...p(-0.6, -0.6));
  ctx.quadraticCurveTo(...p(-8.5, -11.8), ...p(-21.8, -14.2));
  ctx.strokeStyle = far ? f1 : f0;
  ctx.lineWidth = 0.72 + Math.max(0, w.spread) * 0.35;
  ctx.stroke();

  // 强力下拍瞬间的炽金烈焰气浪
  if (!far && w.gust > 0.08) {
    const tip = p(-18.0, -4.0);
    drawWingGust(ctx, tip[0] + 4.0, tip[1] + 3.2, 8.2, 2.6, w.gust, 'rgba(255, 214, 108, 0.9)', -0.14);
  }

  ctx.restore();
}

function drawPhoenixTalon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  goldLit: string,
  goldMid: string,
  edge: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  // 紧收的小段猛禽羽腿与跗跖
  poly(ctx, [[-1.0, -1.6], [1.2, -1.4], [1.6, 0.6], [-0.4, 0.8]], goldMid, edge, 0.42);
  // 三根收束勾弯的实体金色猛禽利爪（前二后一）
  poly(ctx, [[0.8, 0.2], [3.2, -0.2], [3.6, 1.0], [2.4, 0.7], [0.8, 1.1]], goldLit, edge, 0.36);
  poly(ctx, [[0.4, 0.6], [2.4, 1.6], [2.0, 2.7], [1.2, 1.8], [-0.2, 1.2]], goldLit, edge, 0.36);
  poly(ctx, [[-0.2, 0.5], [-1.8, 1.5], [-1.4, 2.5], [-0.6, 1.5], [0.4, 1.0]], goldMid, edge, 0.36);
  ctx.restore();
}

function paintPhoenix(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const diving = (((opts.unit as { status?: Record<string, number> } | undefined)?.status?.['hero-dive'] ?? 0) > 0);
  const pureFire = diving && !opts.dim;
  const f0 = pureFire ? '#ffffff' : opts.dim ? '#f0e8c8' : '#fffce0';
  const f1 = pureFire ? '#fff599' : opts.dim ? '#e0d2a8' : '#ffea6b';
  const f2 = pureFire ? '#ff9618' : opts.dim ? '#c29e74' : '#ff8618';
  const f3 = pureFire ? '#ff2a08' : opts.dim ? '#966858' : '#d42412';
  const fireMat = pureFire ? { ...m, edge: 'rgba(255, 198, 64, 0.85)', goldLit: '#fff8b8', goldMid: '#ffae24' } : m;
  const firePal = pureFire ? { ...pal, mid: '#ff7812', lit: '#fff178', shade: '#e82608' } : pal;
  const f = opts.pose?.joints?.front;
  const w = wingStroke(opts, pureFire ? 4.1 : 2.8, 0.4, pureFire ? 1.38 : 1.2);
  const flameT = opts.idle ? opts.idle.wheel * 4.2 : opts.march ? opts.march.travel * 0.25 : opts.combat ? opts.combat.elapsed * 0.02 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  const sy = opts.airborne ? 10.4 : 1.2;
  drawGroundShadow(ctx, 0.4, sy, 13.8 * w.shadowScale, 4.4 * w.shadowScale, opts.airborne ? 0.24 : 0.36);
  if (opts.airborne || pureFire) {
    ctx.beginPath();
    ctx.ellipse(0.4, sy, (pureFire ? 15.2 : 12.4) * w.shadowScale, (pureFire ? 4.8 : 3.8) * w.shadowScale, 0, 0, Math.PI * 2);
    ctx.strokeStyle = pureFire ? 'rgba(255, 136, 22, 0.88)' : opts.dim ? 'rgba(210, 175, 110, 0.3)' : 'rgba(255, 152, 36, 0.48)';
    ctx.lineWidth = pureFire ? 1.6 : 0.85;
    ctx.stroke();
    if (pureFire) {
      ctx.beginPath();
      ctx.ellipse(0.4, sy, 10.4 * w.shadowScale, 3.1 * w.shadowScale, 0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 244, 150, 0.75)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
  }

  ctx.save();
  ctx.translate(f ? (f.strike - f.load) * 3.4 : 0, w.lift);
  ctx.rotate((f ? (f.strike - f.load) * 0.16 : 0) + w.pitch + (pureFire ? 0.12 : 0));

  // 烈焰俯冲状态：周身爆燃的纯粹太阳烈焰日冕底光！
  if (pureFire) {
    ctx.save();
    const corona = ctx.createRadialGradient(1.2, -16.5, 2.5, 0.0, -16.0, 26.0);
    corona.addColorStop(0, 'rgba(255, 255, 232, 0.82)');
    corona.addColorStop(0.38, 'rgba(255, 194, 46, 0.56)');
    corona.addColorStop(0.72, 'rgba(255, 68, 12, 0.32)');
    corona.addColorStop(1, 'rgba(220, 20, 0, 0)');
    ctx.fillStyle = corona;
    ctx.beginPath();
    ctx.arc(0.4, -16.0, 26.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 1. 远侧高扬飞翼（与近翼同向同步三段关节振翅）
  drawSoaringPhoenixWing(ctx, firePal, fireMat, {
    ox: 1.6,
    oy: -16.8,
    scaleX: 0.86,
    scaleY: 0.92,
    rot: 0.56,
    far: true,
    w,
    f0,
    f1,
    f2,
    f3,
  });

  // 2. 飘逸超长 S 形流火凤尾翎（三条修长火缎带自尾根顺风卷舞）
  const tailWave = Math.sin(w.ph - 1.1) * (pureFire ? 1.8 : 1.1);
  const drawTailStreamer = (
    c1x: number,
    c1y: number,
    c2x: number,
    c2y: number,
    tx: number,
    ty: number,
    w2: number,
    col: string,
  ) => {
    ctx.beginPath();
    ctx.moveTo(-6.2, -10.8);
    ctx.bezierCurveTo(c1x, c1y - w2, c2x, c2y - w2 * 0.65 + tailWave * 0.5, tx, ty + tailWave);
    ctx.bezierCurveTo(c2x + 0.7, c2y + w2 * 0.8 + tailWave * 0.5, c1x + 0.7, c1y + w2, -5.0, -9.4);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = f0;
    ctx.lineWidth = pureFire ? 0.65 : 0.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(tx, ty + tailWave, pureFire ? 1.4 : 1.0, 0, Math.PI * 2);
    ctx.fillStyle = f0;
    ctx.fill();
  };
  drawTailStreamer(-12.6, -8.0, -17.6, -13.6, -23.4, -10.4, pureFire ? 1.7 : 1.25, f3);
  drawTailStreamer(-12.2, -5.6, -18.2, -8.6, -22.6, -3.2, pureFire ? 1.8 : 1.35, f2);
  drawTailStreamer(-10.2, -4.4, -13.4, -1.6, -17.6, 0.8, pureFire ? 1.45 : 1.1, f1);

  // 3. 远侧紧收金色猛禽利爪
  drawPhoenixTalon(ctx, 1.4, -9.2, 0.88, fireMat.goldLit, fireMat.goldMid, fireMat.edge);

  // 4. 流线型 3/4 斜飞神鸟凤躯（俯冲时化作炽白金核的纯粹烈焰躯体！）
  const bodyGrad = ctx.createLinearGradient(-6.8, -10.0, 6.8, -18.6);
  bodyGrad.addColorStop(0, pureFire ? f2 : f3);
  bodyGrad.addColorStop(0.45, pureFire ? f1 : f2);
  bodyGrad.addColorStop(1, pureFire ? f0 : f1);
  ctx.beginPath();
  ctx.moveTo(-6.8, -10.4);
  ctx.bezierCurveTo(-3.4, -16.8, 2.2, -18.8, 5.8, -17.4);
  ctx.bezierCurveTo(8.2, -16.4, 7.6, -12.8, 4.6, -10.8);
  ctx.bezierCurveTo(1.2, -9.0, -3.2, -9.6, -6.8, -10.4);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = fireMat.edge;
  ctx.lineWidth = 0.54;
  ctx.stroke();
  magicGlow(ctx, opts, 1.6, -14.2, pureFire ? 11.2 : 6.4, pureFire ? '#fff280' : f2, 0.5);

  // 优雅贴合胸线的阵营色凤胸饰羽（俯冲时燃烧为炽金火羽）
  ctx.beginPath();
  ctx.moveTo(1.4, -16.8);
  ctx.quadraticCurveTo(5.8, -16.6, 6.2, -13.2);
  ctx.quadraticCurveTo(3.2, -11.4, 0.2, -13.0);
  ctx.quadraticCurveTo(1.4, -14.8, 1.4, -16.8);
  ctx.closePath();
  ctx.fillStyle = firePal.mid;
  ctx.fill();
  ctx.strokeStyle = f1;
  ctx.lineWidth = 0.45;
  ctx.stroke();
  poly(ctx, [[2.2, -16.0], [5.2, -15.4], [3.6, -13.0]], firePal.lit);

  // 近侧立体金色猛禽利爪（从腹下羽毛收束探出）
  drawPhoenixTalon(ctx, -1.0, -8.8, 1.0, fireMat.goldLit, fireMat.goldMid, fireMat.edge);

  // 5. 纤细修长的 S 形神鸟优雅长颈
  ctx.beginPath();
  ctx.moveTo(4.0, -17.2);
  ctx.bezierCurveTo(4.4, -20.8, 7.6, -23.4, 9.8, -24.4);
  ctx.lineTo(10.8, -23.0);
  ctx.bezierCurveTo(8.8, -21.4, 6.8, -19.0, 6.2, -15.6);
  ctx.closePath();
  ctx.fillStyle = pureFire ? f0 : f1;
  ctx.fill();
  ctx.strokeStyle = fireMat.edge;
  ctx.lineWidth = 0.48;
  ctx.stroke();

  // 6. 俊逸锐利的猛禽凤首 + 弧形流火长凤冠
  ctx.beginPath();
  ctx.moveTo(9.4, -25.4);
  ctx.bezierCurveTo(6.4, -29.2, 2.2, -30.4, -1.8, -28.8);
  ctx.quadraticCurveTo(2.4, -27.8, 8.2, -24.2);
  ctx.closePath();
  ctx.fillStyle = f3;
  ctx.fill();
  ctx.strokeStyle = fireMat.edge;
  ctx.lineWidth = 0.36;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(10.0, -25.4);
  ctx.bezierCurveTo(7.4, -28.4, 4.0, -29.0, 1.0, -27.4);
  ctx.quadraticCurveTo(4.4, -26.8, 9.0, -24.4);
  ctx.closePath();
  ctx.fillStyle = f1;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(9.0, -24.6);
  ctx.quadraticCurveTo(5.4, -26.2, 2.6, -25.2);
  ctx.quadraticCurveTo(5.6, -24.6, 8.6, -23.6);
  ctx.closePath();
  ctx.fillStyle = f2;
  ctx.fill();

  // 精致流线猛禽凤首
  ctx.beginPath();
  ctx.moveTo(8.4, -24.2);
  ctx.quadraticCurveTo(9.4, -26.2, 12.2, -25.6);
  ctx.lineTo(13.2, -24.2);
  ctx.quadraticCurveTo(11.6, -22.6, 9.2, -22.8);
  ctx.closePath();
  ctx.fillStyle = f0;
  ctx.fill();
  ctx.strokeStyle = fireMat.edge;
  ctx.lineWidth = 0.44;
  ctx.stroke();
  // 锋利下弯黄金鹰喙
  ctx.beginPath();
  ctx.moveTo(12.2, -25.2);
  ctx.quadraticCurveTo(15.2, -24.6, 16.4, -22.6);
  ctx.quadraticCurveTo(14.4, -23.0, 12.2, -23.2);
  ctx.closePath();
  ctx.fillStyle = fireMat.goldLit;
  ctx.fill();
  ctx.strokeStyle = fireMat.edge;
  ctx.lineWidth = 0.4;
  ctx.stroke();
  // 凌厉火凤凤目
  poly(ctx, [[10.2, -24.8], [12.0, -24.5], [11.0, -23.9]], pureFire ? '#ff4400' : '#b81d0e');
  ctx.fillStyle = f0;
  ctx.fillRect(10.8, -24.6, 0.65, 0.42);

  // 7. 近侧宏大斜掠主飞翼（与远翼同向同步爆发下拍！）
  drawSoaringPhoenixWing(ctx, firePal, fireMat, {
    ox: -0.2,
    oy: -15.2,
    scaleX: 1.05,
    scaleY: 1.05,
    rot: 0.08,
    far: false,
    w,
    f0,
    f1,
    f2,
    f3,
  });

  // 8. 烈焰俯冲专属：全身翻腾燃烧的纯粹火舌 + 高速尾流余烬星雨！
  if (pureFire) {
    ctx.save();
    // 沿躯干、羽翼与头冠熊熊窜起的 7 道动态火舌
    const tongues: ReadonlyArray<readonly [number, number, number, number]> = [
      [-10.5, -16.5, 6.2, 0.0],
      [-5.2, -21.0, 7.6, 1.1],
      [1.8, -22.2, 8.2, 2.2],
      [7.4, -26.4, 6.4, 3.1],
      [4.5, -14.5, 6.8, 4.0],
      [-14.2, -11.5, 5.8, 5.0],
      [-2.0, -10.0, 5.4, 5.8],
    ];
    for (const [tx, ty, h, phOff] of tongues) {
      const flick = Math.sin(flameT + phOff) * 2.1;
      const sway = Math.cos(flameT * 1.3 + phOff) * 1.6;
      const fh = h + flick * 0.65;
      ctx.globalAlpha = 0.84;
      ctx.fillStyle = '#ff6a00';
      ctx.beginPath();
      ctx.moveTo(tx - 2.3, ty);
      ctx.quadraticCurveTo(tx - 1.6 + sway * 0.5, ty - fh * 0.55, tx + sway, ty - fh);
      ctx.quadraticCurveTo(tx + 1.8 + sway * 0.4, ty - fh * 0.45, tx + 2.3, ty);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = '#fff9c4';
      ctx.beginPath();
      ctx.moveTo(tx - 1.1, ty - 0.4);
      ctx.quadraticCurveTo(tx + sway * 0.5, ty - fh * 0.5, tx + sway * 0.7, ty - fh * 0.65);
      ctx.quadraticCurveTo(tx + 1.1, ty - fh * 0.3, tx + 1.1, ty - 0.4);
      ctx.closePath();
      ctx.fill();
    }
    // 密集飞溅的白金火星
    for (let i = 0; i < 8; i++) {
      const cyc = ((flameT * 0.28 + i * 0.125) % 1 + 1) % 1;
      const sx2 = 6.0 - cyc * 28.0 + Math.sin(flameT + i * 1.9) * 3.0;
      const sy2 = -10.0 - (i % 4) * 5.2 - cyc * 9.0;
      ctx.globalAlpha = Math.sin(cyc * Math.PI) * 0.95;
      ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#ffcf38';
      ctx.beginPath();
      ctx.arc(sx2, sy2, 1.15 - cyc * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else {
    // 常规态：飞掠轨迹散落的炽金余烬火星
    ctx.fillStyle = f0;
    for (const [ex, ey, er] of [[-18.6, -27.2, 0.72], [-22.4, -14.2, 0.62], [11.2, -32.6, 0.68], [-9.4, -3.2, 0.58]] as const) {
      ctx.beginPath();
      ctx.arc(ex, ey, er, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   12. 刺客大师（assassin-master · 430 金 · 时代 4 英雄 · 收割 / 隐匿）
   极具动感的低伏影袭宗师英雄（彻底告别呆立 A 字姿势！）：
   极低前倾冲刺伏击姿 + 蹬地急掠双腿与暗影残影气浪 + 狂风横卷双尾猩红长围巾 + 低压银面兜帽 + 前手弧光月牙斩刃 + 后手反握影匕
   隐匿态（hero-vanish）自动进入半透明幽紫影雾潜行相，身周暗雾翻涌、双目与双刃在迷雾中透出森然寒芒！
   ========================================================================= */
function paintAssassinMaster(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const vanished = (((opts.unit as { status?: Record<string, number> } | undefined)?.status?.['hero-vanish'] ?? 0) > 0);
  const bladeGlow = vanished ? '#d9a6ff' : opts.dim ? '#b6cdd6' : '#8ef4ff';
  const shadowWisp = vanished
    ? 'rgba(138, 72, 224, 0.46)'
    : opts.dim
      ? 'rgba(95, 115, 130, 0.28)'
      : 'rgba(62, 198, 232, 0.30)';
  const f = opts.pose?.joints?.front;
  const slash = f ? f.strike * 1.24 - f.load * 0.54 : 0;
  const fl = (opts.idle?.wind ?? 0);
  const vPhase = opts.idle ? opts.idle.wheel * 2.6 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, -0.4, 1.0, 10.6, 3.0, vanished ? 0.18 : 0.34);

  // 隐匿态：脚下暗紫影蚀潜行法阵环（常驻呼吸脉动）
  if (vanished) {
    const vp = Math.sin(vPhase) * 0.55;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0.0, 1.0, 11.2 + vp, 3.6 + vp * 0.3, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(42, 18, 76, 0.36)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(182, 116, 255, 0.72)';
    ctx.lineWidth = 1.05;
    ctx.setLineDash([3.2, 2.2]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 隐匿态本体进入半透明幽影虚化，突出“已潜入阴影”的直观反馈
  ctx.save();
  if (vanished) ctx.globalAlpha *= 0.58 + Math.sin(vPhase) * 0.06;

  // 3. 爆发蹬地急掠双腿（后腿大力向后蹬伸、前膝深屈蓄势前冲！）
  if (opts.march) {
    walkingLegs(ctx, opts.march.front, m.edge, m.steelShade, m.ironDark, m.ironDark, 9.6);
  } else {
    // 后蹬腿
    poly(ctx, [[-3.6, -9.8], [-1.0, -9.2], [-6.8, -4.4], [-11.2, -1.2], [-12.6, -2.4], [-8.4, -6.2]], m.ironDark, m.edge, 0.54);
    // 前弓步深屈腿
    poly(ctx, [[-0.6, -9.6], [2.4, -9.0], [5.8, -5.4], [5.4, 0.2], [2.8, 0.2], [3.0, -4.8], [-0.4, -6.8]], m.steelShade, m.edge, 0.54);
    poly(ctx, [[3.4, -5.8], [5.8, -5.4], [5.2, -3.2], [3.0, -3.8]], m.goldLit);
  }

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.16);

  // 1. 疾影步暗影残影气浪（拖曳于身后，烘托英雄级隐匿疾袭速度感！）
  ctx.beginPath();
  ctx.moveTo(-2.0, -14.0);
  ctx.quadraticCurveTo(-12.0, -13.6, -18.8, -8.8 + fl * 0.8);
  ctx.quadraticCurveTo(-13.2, -7.6, -16.8, -3.8 + fl * 0.6);
  ctx.quadraticCurveTo(-8.8, -5.6, -1.6, -7.8);
  ctx.closePath();
  ctx.fillStyle = shadowWisp;
  ctx.fill();

  // 2. 迎风水平狂卷的英雄阵营双尾长围巾与撕裂暗影披风
  ctx.save();
  ctx.translate(2.4, -15.4);
  ctx.rotate(fl * 0.15);
  ctx.translate(-2.4, 15.4);
  ctx.beginPath();
  ctx.moveTo(2.4, -15.4);
  ctx.quadraticCurveTo(-6.2, -18.6, -16.8, -15.4);
  ctx.quadraticCurveTo(-12.2, -13.4, -15.4, -10.8);
  ctx.quadraticCurveTo(-6.6, -12.8, 0.6, -12.6);
  ctx.closePath();
  ctx.fillStyle = pal.mid;
  ctx.fill();
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  // 围巾亮面折带
  ctx.beginPath();
  ctx.moveTo(1.8, -15.0);
  ctx.quadraticCurveTo(-5.8, -17.4, -13.6, -15.0);
  ctx.strokeStyle = pal.lit;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.restore();

  // 4. 向前飞扬的暗金风衣燕尾下摆 + 极低前倾冲刺胸甲
  poly(ctx, [[-4.2, -10.2], [1.4, -9.2], [-3.2, -4.4], [-10.6, -6.4]], '#181b21', m.goldMid, 0.52);
  poly(ctx, [
    [-2.4, -13.4], [4.6, -15.6], [6.4, -11.6], [1.2, -8.4], [-3.2, -9.4],
  ], '#222730', m.edge, 0.58);
  poly(ctx, [[-1.8, -13.0], [4.2, -15.0], [4.4, -12.2], [-1.6, -10.2]], m.steelShade);
  // 阵营斜挎战带与金扣
  poly(ctx, [[-2.4, -10.4], [2.8, -9.2], [2.4, -8.0], [-2.8, -9.2]], pal.lit);
  // 流线锐利鎏金轻肩铠
  poly(ctx, [[-0.6, -15.2], [3.6, -16.6], [4.4, -14.2], [0.2, -13.0]], m.steelLit, m.goldLit, 0.48);

  // 5. 后臂向后反握寒光影匕（蓄力待发）
  ctx.save();
  ctx.translate(-1.0, -12.4);
  ctx.rotate(-slash * 0.65);
  ctx.translate(1.0, 12.4);
  poly(ctx, [[-1.6, -12.6], [0.2, -12.2], [-4.8, -9.6], [-6.0, -10.8]], m.steelShade, m.edge, 0.46);
  poly(ctx, [[-5.2, -10.6], [-12.8, -7.8], [-10.2, -6.4], [-4.4, -9.4]], bladeGlow, m.edge, 0.46);
  ctx.restore();

  // 6. 低伏压低的深尖兜帽 + 银面幻影面罩 + 凌厉寒芒双目
  const hx = 5.4;
  const hy = -16.6;
  poly(ctx, [[hx - 1.6, hy + 1.2], [hx + 1.0, hy + 1.4], [hx + 0.6, hy + 2.8], [hx - 2.0, hy + 2.2]], '#181b21');
  poly(ctx, [[hx - 1.6, hy - 0.6], [hx + 1.9, hy - 0.6], [hx + 1.6, hy + 1.8], [hx - 1.4, hy + 1.8]], m.steelLit, m.edge, 0.44);
  poly(ctx, [
    [hx - 3.0, hy + 0.6], [hx - 2.6, hy - 2.8], [hx + 0.4, hy - 3.8],
    [hx + 2.6, hy - 1.6], [hx + 2.2, hy - 0.2], [hx - 0.8, hy - 0.6],
  ], '#181b21', m.goldLit, 0.54);
  // 寒冰发光眼锋
  ctx.fillStyle = bladeGlow;
  ctx.fillRect(hx + 0.1, hy - 0.3, 1.3, 0.55);

  // 7. 前臂低掠前斩的弧形月牙影刃 + 耀眼半月青银斩击刀光！
  ctx.save();
  ctx.translate(4.4, -13.6);
  ctx.rotate(slash);
  ctx.translate(-4.4, 13.6);
  poly(ctx, [[3.4, -14.0], [5.2, -13.2], [8.8, -10.6], [7.2, -9.4]], m.steelLit, m.edge, 0.48);
  // 斩击残影月弧刀光
  ctx.beginPath();
  ctx.moveTo(8.2, -17.6);
  ctx.quadraticCurveTo(18.6, -15.8, 17.8, -6.8);
  ctx.quadraticCurveTo(16.2, -13.6, 8.2, -15.4);
  ctx.closePath();
  ctx.fillStyle = vanished ? 'rgba(204, 138, 255, 0.62)' : opts.dim ? 'rgba(182, 205, 214, 0.42)' : 'rgba(142, 244, 255, 0.56)';
  ctx.fill();
  // 寒光长弯月牙影刃本体
  poly(ctx, [[7.4, -10.8], [16.8, -14.8], [14.8, -11.4], [7.8, -9.4]], bladeGlow, m.edge, 0.5);
  strokeSeg(ctx, 8.0, -10.4, 15.8, -14.0, '#ffffff', 0.6);
  ctx.restore();

  ctx.restore();
  ctx.restore(); // 结束隐匿半透明作用域

  // 隐匿态外层常驻暗紫影雾翻涌 + 刺破阴影的森然双目与刃芒（全不透明绘制，极具潜行压迫感！）
  if (vanished) {
    ctx.save();
    // 1. 缠绕身周袅袅升腾的暗紫影雾团
    for (let i = 0; i < 6; i++) {
      const cyc = opts.idle ? (opts.idle.smoke * 0.95 + i / 6) % 1 : i / 6;
      const ang = vPhase * 0.8 + i * 1.15;
      const sx2 = Math.cos(ang) * (6.2 + (i % 3) * 2.2);
      const sy2 = -2.2 - cyc * 17.5;
      ctx.globalAlpha = Math.sin(cyc * Math.PI) * 0.52;
      ctx.fillStyle = i % 2 === 0 ? '#3a1a66' : '#8a4be0';
      ctx.beginPath();
      ctx.arc(sx2, sy2, 2.8 + cyc * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // 2. 穿透暗影迷雾的锋利紫白眼锋与影刃寒光
    ctx.globalAlpha = 0.95;
    magicGlow(ctx, opts, 6.2, -16.6, 3.8, '#d48cff', 0.6);
    ctx.fillStyle = '#f8e6ff';
    ctx.fillRect(5.5, -16.9, 1.6, 0.65);
    strokeSeg(ctx, 9.6, -11.4, 16.4, -14.6, '#f2d9ff', 0.95);
    ctx.restore();
  }

  ctx.restore();
}

/* =========================================================================
   13. 神圣骑士长（holy-knight-lord · 470 金 · 时代 4 英雄 · 14甲/170血/圣旗）
   白金堡垒圣骑宗师：翼状鎏金重肩甲 + 烈日金光环 + 左持巨型教堂金十字塔盾 + 右立高耸「圣旗」大王旗
   ========================================================================= */
function paintHolyKnightLord(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const swing = f ? f.strike * 0.85 - f.load * 0.35 : 0;
  const fl = (opts.idle?.wind ?? 0);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 1.0, 9.2, 3.5, 0.36);

  // 2. 宽大圣白金边长披风
  ctx.save();
  ctx.translate(-4.4, -18.8);
  ctx.rotate(fl * 0.08);
  ctx.translate(4.4, 18.8);
  poly(ctx, [[-4.4, -18.8], [-8.8, -9.2], [-7.2, -0.6], [4.4, -1.0], [4.8, -18.0]], pal.shade, m.goldLit, 0.56);
  ctx.restore();

  // 3. 极厚重白金全钢护腿（实心连至战裙 -11.2）
  if (opts.march) {
    walkingLegs(ctx, opts.march.front, m.edge, m.steelLit, m.steelShade, m.ironDark, 11.2);
  } else {
    poly(ctx, [[-3.8, -11.2], [-0.8, -11.2], [-1.8, -0.2], [-4.6, -0.4]], m.steelShade, m.edge, 0.56);
    poly(ctx, [[0.8, -11.2], [3.8, -11.0], [4.6, 0.0], [1.6, 0.0]], m.steelLit, m.edge, 0.56);
  }

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.08);

  // 1. 标志性高耸「圣旗」大旗杆与迎风烈日金边阵营巨旗（1x 实战一眼认出圣旗英雄！）
  ctx.save();
  ctx.translate(6.4, -14.8);
  ctx.rotate(swing);
  ctx.translate(-6.4, 14.8);
  strokeSeg(ctx, 6.2, 0.8, 7.6, -30.8, m.edge, 2.35);
  strokeSeg(ctx, 6.2, 0.8, 7.6, -30.8, m.goldLit, 1.3);
  // 旗顶圣日十字枪尖
  poly(ctx, [[6.8, -30.6], [7.6, -33.6], [8.4, -30.6]], m.goldLit, m.edge, 0.44);
  strokeSeg(ctx, 5.8, -31.2, 9.4, -31.2, m.goldLit, 0.9);
  // 宽阔飘扬圣旗旗面
  poly(ctx, [
    [7.4, -29.8], [-4.2, -29.2 + fl * 1.4], [-2.2, -25.4 + fl * 1.1], [-4.6, -21.8 + fl * 1.5], [7.0, -22.8],
  ], pal.mid, m.goldLit, 0.72);
  poly(ctx, [[7.2, -29.4], [1.4, -29.2 + fl * 0.7], [1.6, -22.6 + fl * 0.7], [6.8, -23.0]], pal.lit);
  strokeSeg(ctx, 2.2, -28.4 + fl * 0.5, 2.2, -23.6 + fl * 0.5, m.goldLit, 0.85);
  strokeSeg(ctx, 0.0, -26.0 + fl * 0.7, 4.4, -26.0 + fl * 0.3, m.goldLit, 0.85);
  ctx.restore();

  // 4. 鎏金战袍裙 + 14甲巨厚白金板甲胸铠
  poly(ctx, [[-4.4, -11.8], [4.2, -11.6], [4.8, -5.4], [-4.6, -5.6]], pal.mid, m.goldLit, 0.58);
  poly(ctx, [[-4.4, -19.2], [4.4, -18.8], [4.0, -11.0], [-4.2, -11.2]], m.steelLit, m.goldLit, 0.64);
  poly(ctx, [[-2.0, -18.4], [2.0, -18.2], [1.8, -11.4], [-2.0, -11.6]], pal.mid);
  strokeSeg(ctx, 0.0, -18.0, 0.0, -11.8, m.goldLit, 0.95);
  strokeSeg(ctx, -1.6, -15.6, 1.6, -15.5, m.goldLit, 0.95);

  // 对称圣翼重肩铠
  poly(ctx, [[-6.2, -19.6], [-2.0, -19.4], [-2.0, -15.6], [-5.8, -16.0]], m.steelLit, m.goldLit, 0.58);
  poly(ctx, [[2.0, -19.4], [6.2, -19.0], [5.8, -15.4], [2.0, -15.6]], m.steelMid, m.goldLit, 0.58);
  poly(ctx, [[-5.6, -19.4], [-8.0, -22.2], [-3.8, -19.6]], m.clothLit, m.goldLit, 0.42);
  poly(ctx, [[5.6, -19.0], [8.0, -21.8], [3.8, -19.2]], m.clothLit, m.goldLit, 0.42);

  // 5. 实心钢领 + 圣日光环 + 金冠封闭大盔
  poly(ctx, [[-1.6, -20.2], [1.6, -20.0], [2.0, -18.6], [-2.0, -18.8]], m.steelShade);
  ctx.beginPath();
  ctx.arc(0.0, -22.0, 4.8, 0, Math.PI * 2);
  ctx.fillStyle = m.lightGlow;
  ctx.fill();
  magicGlow(ctx, opts, 0.0, -22.0, 5.4, m.goldLit, 0.5);
  poly(ctx, [
    [-2.3, -21.8], [-2.0, -24.4], [0.0, -25.8], [2.0, -24.4], [2.3, -21.8], [1.5, -19.8], [-1.5, -19.8],
  ], m.steelLit, m.goldLit, 0.58);
  strokeSeg(ctx, -1.3, -22.0, 1.5, -22.0, m.ironDark, 0.78);
  strokeSeg(ctx, 0.0, -25.4, 0.0, -20.2, m.goldLit, 0.72);

  // 6. 右护臂紧握圣旗杆 + 左持巨型教堂金边塔盾
  poly(ctx, [[3.2, -17.6], [4.8, -17.2], [7.0, -13.6], [5.6, -12.6], [3.0, -15.8]], m.steelLit, m.edge, 0.5);
  poly(ctx, [[-7.6, -17.6], [-1.2, -17.4], [-1.4, -2.4], [-4.5, -0.4], [-7.4, -2.6]], m.steelLit, m.goldLit, 1.05);
  poly(ctx, [[-6.6, -16.0], [-2.2, -15.8], [-2.4, -3.6], [-4.5, -2.0], [-6.4, -3.8]], pal.mid);
  poly(ctx, [[-6.4, -15.8], [-4.4, -15.8], [-4.5, -2.4], [-6.2, -3.9]], pal.lit);
  strokeSeg(ctx, -4.4, -15.0, -4.5, -3.2, m.goldLit, 0.9);
  strokeSeg(ctx, -6.2, -11.4, -2.6, -11.3, m.goldLit, 0.9);

  ctx.restore();
  ctx.restore();
}

export const FANTASY_ERA4_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  'royal-king': { paint: paintRoyalKing, ringRx: 12.0, ringRy: 5.1, barY: 5.2, hitTop: 30 },
  'royal-guard': { paint: paintRoyalGuard, ringRx: 11.4, ringRy: 4.9, barY: 5.0, hitTop: 31 },
  alchemist: { paint: paintAlchemist, ringRx: 10.8, ringRy: 4.6, barY: 4.8, hitTop: 28 },
  werewolf: { paint: paintWerewolf, ringRx: 11.6, ringRy: 4.9, barY: 5.0, hitTop: 28 },
  'two-head-giant': { paint: paintTwoHeadGiant, ringRx: 12.6, ringRy: 5.4, barY: 5.6, hitTop: 30 },
  siren: { paint: paintSiren, waterUnit: true, barY: 6.0, hitTop: 25 },
  elementalist: { paint: paintElementalist, ringRx: 11.4, ringRy: 4.8, barY: 5.0, hitTop: 28 },
  vampire: { paint: paintVampire, ringRx: 11.8, ringRy: 4.8, barY: 3.6, hitTop: 31 },
  'clockwork-golem': { paint: paintClockworkGolem, ringRx: 12.0, ringRy: 5.1, barY: 5.2, hitTop: 28 },
  hydra: { paint: paintHydra, ringRx: 13.8, ringRy: 5.8, barY: 6.2, hitTop: 31 },
  phoenix: { paint: paintPhoenix, ringRx: 13.0, ringRy: 5.2, barY: 3.6, hitTop: 32 },
  'assassin-master': { paint: paintAssassinMaster, ringRx: 11.4, ringRy: 4.8, barY: 5.0, hitTop: 28 },
  'holy-knight-lord': { paint: paintHolyKnightLord, ringRx: 12.6, ringRy: 5.4, barY: 5.6, hitTop: 34 },
};
