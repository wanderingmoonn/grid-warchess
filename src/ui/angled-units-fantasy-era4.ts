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
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 0.9, 8.4, 3.3, 0.35);

  // 宽大貂绒白边阵营王者披风
  poly(ctx, [[-4.4, -18.4], [-9.4, -9.2], [-7.8, -0.6], [4.8, -1.0], [5.2, -17.6]], pal.shade, m.edge, 0.56);
  poly(ctx, [[-4.2, -18.2], [-8.4, -9.4], [-7.2, -1.6], [-2.8, -2.0], [-1.8, -17.8]], pal.mid);
  // 白色貂绒领肩滚边
  poly(ctx, [[-5.6, -18.8], [5.2, -18.4], [5.4, -16.2], [-5.8, -16.6]], m.clothLit, m.edgeSoft, 0.44);

  // 重型鎏金钢护腿（实心连至王袍裙 -11.0）
  poly(ctx, [[-3.4, -11.0], [-0.7, -11.0], [-1.8, -0.4], [-4.2, -0.5]], m.steelShade, m.edge, 0.54);
  poly(ctx, [[0.5, -11.0], [3.2, -10.8], [4.0, -0.2], [1.4, -0.2]], m.steelLit, m.edge, 0.54);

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
  poly(ctx, [[3.0, -17.4], [4.6, -17.0], [7.2, -13.6], [5.6, -12.4], [2.8, -15.4]], m.steelLit, m.edge, 0.48);
  strokeSeg(ctx, 5.4, -11.4, 6.8, -13.8, m.leatherDark, 1.35);
  strokeSeg(ctx, 4.4, -14.2, 8.6, -12.6, m.goldLit, 1.35);
  poly(ctx, [[5.9, -13.8], [10.4, -27.2], [11.4, -25.4], [7.2, -13.2]], m.steelLit, m.edge, 0.52);
  strokeSeg(ctx, 6.6, -14.0, 10.4, -25.6, m.goldLit, 0.6);

  // 左臂持黄金王冠纹章鸢形重盾
  poly(ctx, [[-4.8, -16.8], [-3.2, -16.6], [-3.4, -12.8], [-5.0, -13.0]], m.steelMid, m.edge, 0.46);
  poly(ctx, [[-6.4, -16.4], [-1.4, -16.2], [-1.8, -9.0], [-4.0, -6.2], [-6.6, -9.2]], pal.mid, m.goldLit, 1.0);
  poly(ctx, [[-6.1, -16.0], [-3.9, -16.0], [-4.0, -6.8], [-6.3, -9.3]], pal.lit);
  poly(ctx, [[-5.1, -11.8], [-4.8, -13.6], [-4.0, -12.4], [-3.2, -13.6], [-2.9, -11.8]], m.goldLit);

  ctx.restore();
}

/* =========================================================================
   2. 皇家守卫（royal-guard · 255 金 · 10甲 · 阵列免疫溅射 / 盾墙）
   华丽羽冠全覆鎏金板甲卫士 + 落地金边皇家巨型塔盾 + 高耸皇家银金战戟
   ========================================================================= */
function paintRoyalGuard(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 0.8, 7.6, 3.0);

  // 全覆钢护腿（实心连至战裙 -10.8）
  poly(ctx, [[-3.2, -10.8], [-0.6, -10.8], [-1.6, -0.4], [-3.8, -0.4]], m.steelShade, m.edge, 0.54);
  poly(ctx, [[0.6, -10.8], [3.2, -10.6], [3.8, -0.2], [1.4, -0.2]], m.steelLit, m.edge, 0.54);

  // 皇家金边阵营护裙与重胸铠
  poly(ctx, [[-3.8, -11.4], [3.6, -11.2], [4.2, -5.6], [-4.0, -5.8]], pal.mid, m.goldMid, 0.54);
  poly(ctx, [[-3.8, -18.0], [3.6, -17.6], [3.4, -10.6], [-3.6, -10.8]], m.steelLit, m.edge, 0.58);
  poly(ctx, [[-1.6, -17.4], [1.6, -17.2], [1.4, -11.0], [-1.6, -11.2]], pal.mid);
  poly(ctx, [[-4.6, -18.2], [-1.6, -18.4], [-1.6, -15.2], [-4.6, -15.4]], m.steelLit, m.goldLit, 0.52);
  poly(ctx, [[1.6, -18.0], [4.6, -17.6], [4.4, -14.8], [1.6, -15.0]], m.steelMid, m.goldLit, 0.52);

  // 实心护颈 + 封闭皇家羽冠大盔 + 高扬阵营长翎
  poly(ctx, [[-1.4, -19.2], [1.5, -19.0], [1.8, -17.6], [-1.6, -17.8]], m.steelShade);
  poly(ctx, [[-1.2, -23.8], [-6.8, -25.8], [-5.2, -22.2], [-1.0, -21.8]], pal.lit, m.edgeSoft, 0.42);
  poly(ctx, [
    [-2.1, -21.0], [-1.9, -23.4], [0.1, -24.8], [2.1, -23.2], [2.2, -21.0], [1.4, -19.0], [-1.4, -19.0],
  ], m.steelLit, m.edge, 0.56);
  strokeSeg(ctx, -1.2, -21.2, 1.5, -21.2, m.ironDark, 0.72);
  strokeSeg(ctx, 0.1, -24.6, 0.1, -19.4, m.goldLit, 0.65);

  // 右臂紧握高耸皇家银金战戟（Halberd）
  poly(ctx, [[2.6, -16.8], [4.2, -16.4], [6.2, -12.8], [4.8, -11.8], [2.4, -14.8]], m.steelLit, m.edge, 0.48);
  strokeSeg(ctx, 5.2, 0.4, 7.0, -27.4, m.edge, 2.05);
  strokeSeg(ctx, 5.2, 0.4, 7.0, -27.4, m.woodMid, 1.15);
  // 戟尖与月牙斧刃
  poly(ctx, [[6.4, -27.0], [7.2, -31.2], [7.8, -26.8]], m.steelLit, m.edge, 0.46);
  poly(ctx, [[6.8, -26.2], [11.0, -24.8], [10.4, -20.6], [6.6, -22.4]], m.steelLit, m.goldLit, 0.52);
  poly(ctx, [[6.4, -24.8], [3.6, -24.0], [6.4, -22.8]], m.goldLit, m.edge, 0.42);

  // 左臂持落地皇家金边巨型塔盾（阵列免疫溅射的核心视觉！）
  poly(ctx, [[-7.2, -17.4], [-1.0, -17.2], [-1.2, -2.0], [-4.2, -0.4], [-7.0, -2.2]], m.steelLit, m.goldLit, 0.96);
  poly(ctx, [[-6.2, -15.8], [-2.0, -15.6], [-2.2, -3.4], [-4.2, -2.0], [-6.0, -3.6]], pal.mid);
  poly(ctx, [[-6.0, -15.6], [-4.1, -15.6], [-4.2, -2.4], [-5.8, -3.7]], pal.lit);
  strokeSeg(ctx, -4.1, -14.8, -4.2, -3.4, m.goldLit, 0.78);
  strokeSeg(ctx, -5.8, -11.2, -2.4, -11.1, m.goldLit, 0.78);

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
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.2, 0.7, 6.6, 2.5);

  // 背后发光铜框玻璃炼金药液背包罐（一眼区分普通法师与炼金术士！）
  poly(ctx, [[-6.8, -17.2], [-2.0, -17.0], [-2.0, -8.8], [-6.8, -9.0]], m.goldMid, m.edge, 0.54);
  poly(ctx, [[-6.1, -15.8], [-2.7, -15.6], [-2.7, -10.2], [-6.1, -10.4]], fireMid);
  poly(ctx, [[-5.8, -15.2], [-4.2, -15.2], [-4.2, -11.0], [-5.8, -11.0]], fireLit);
  // 顶部铜管弯嘴
  strokeSeg(ctx, -4.4, -17.0, -4.4, -19.2, m.goldLit, 1.15);
  strokeSeg(ctx, -4.4, -19.2, -2.4, -18.8, m.goldLit, 0.95);

  // 稳健皮裤长靴（实心接腰 -9.8）
  poly(ctx, [[-2.4, -9.8], [-0.4, -9.8], [-1.8, -0.4], [-3.4, -0.5]], m.leatherDark, m.edge, 0.48);
  poly(ctx, [[0.3, -9.8], [2.3, -9.6], [3.0, -0.2], [1.2, -0.2]], m.leatherMid, m.edge, 0.48);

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
  poly(ctx, [[2.0, -15.2], [3.4, -14.8], [6.2, -16.6], [5.2, -17.8], [1.8, -13.8]], pal.lit, m.edge, 0.46);
  ctx.beginPath();
  ctx.arc(6.6, -18.8, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = opts.dim ? 'rgba(195, 160, 110, 0.26)' : 'rgba(255, 136, 40, 0.36)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(6.6, -18.0, 1.9, 0, Math.PI * 2);
  ctx.fillStyle = fireMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.46;
  ctx.stroke();
  poly(ctx, [[5.9, -19.8], [7.3, -19.8], [7.1, -21.2], [6.1, -21.2]], m.steelLit, m.edgeSoft, 0.36);
  poly(ctx, [[6.0, -21.2], [6.8, -23.6], [7.6, -21.2]], fireLit);

  poly(ctx, [[-3.6, -15.2], [-2.2, -15.0], [-4.8, -12.4], [-5.8, -13.4]], pal.mid, m.edge, 0.46);
  ctx.beginPath();
  ctx.arc(-6.0, -13.4, 1.45, 0, Math.PI * 2);
  ctx.fillStyle = vialGreen;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.42;
  ctx.stroke();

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
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 0.9, 8.6, 3.2);

  // 蓬松灰狼尾
  poly(ctx, [[-3.4, -9.2], [-9.4, -7.8], [-11.2, -5.0], [-7.8, -5.2], [-3.4, -7.4]], furDark, m.edge, 0.5);

  // 健壮反曲狼人双腿（实心接腰 -9.8）
  poly(ctx, [[-3.6, -9.8], [-0.8, -9.8], [-3.4, -3.6], [-2.2, 0.4], [-4.6, 0.4], [-5.2, -4.0]], furDark, m.edge, 0.54);
  poly(ctx, [[0.6, -9.8], [3.4, -9.6], [4.6, -3.6], [3.8, 0.6], [1.4, 0.6], [2.2, -3.8]], furMid, m.edge, 0.54);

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
  poly(ctx, [[-4.8 + lean, -17.6], [-2.8 + lean, -17.2], [-6.6, -11.8], [-8.4, -12.8]], furDark, m.edge, 0.52);
  strokeSeg(ctx, -7.8, -12.2, -9.8, -10.8, m.boneLit, 0.72);
  strokeSeg(ctx, -7.2, -11.6, -8.8, -9.8, m.boneLit, 0.72);
  poly(ctx, [[2.6 + lean, -17.4], [4.6 + lean, -16.8], [8.8, -13.0], [7.2, -11.6]], furLit, m.edge, 0.54);
  poly(ctx, [[6.4, -13.6], [8.4, -12.4], [7.8, -11.4], [5.8, -12.6]], m.ironDark);
  strokeSeg(ctx, 8.2, -12.6, 10.6, -13.6, m.boneLit, 0.78);
  strokeSeg(ctx, 8.0, -12.0, 10.4, -12.2, m.boneLit, 0.78);
  strokeSeg(ctx, 7.6, -11.4, 9.6, -10.8, m.boneLit, 0.72);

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
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.2, 1.1, 10.6, 4.0);

  // 粗壮巨柱双腿与绑皮战靴
  poly(ctx, [[-5.6, -9.8], [-1.2, -9.8], [-2.2, 0.6], [-6.4, 0.6]], skinD, m.edge, 0.6);
  poly(ctx, [[1.0, -9.8], [5.4, -9.6], [6.4, 0.8], [2.2, 0.8]], skinM, m.edge, 0.6);
  poly(ctx, [[-6.5, -3.4], [-2.0, -3.2], [-2.0, 0.9], [-6.7, 0.8]], m.leatherDark);
  poly(ctx, [[2.0, -3.4], [6.4, -3.2], [6.6, 1.0], [2.0, 1.0]], m.leatherDark);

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
  poly(ctx, [[5.4, -18.4], [7.8, -17.8], [9.8, -13.2], [7.2, -12.0]], skinL, m.edge, 0.56);
  poly(ctx, [[7.0, -12.2], [9.4, -12.8], [13.8, -26.8], [9.4, -27.8], [6.4, -13.0]], m.woodMid, m.edge, 0.6);
  strokeSeg(ctx, 8.8, -23.4, 12.8, -22.4, m.steelLit, 1.3);
  poly(ctx, [[12.6, -25.0], [14.8, -25.6], [13.2, -23.6]], m.steelLit, m.edge, 0.4);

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
}

/* =========================================================================
   6. 海妖（siren · 200 金 · 水军 / 射程 3 / 拖入深海）
   破浪人鱼妖姬（水上波纹无陆环）：珠光碧鳞人鱼尾 + 飘逸海紫长发珊瑚冠 + 涡流潮汐双臂牵引波环
   ========================================================================= */
function paintSiren(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const tailLit = opts.dim ? '#9eb8b8' : '#6be3d4';
  const tailMid = opts.dim ? '#749094' : '#2ea3a8';
  const tailDark = opts.dim ? '#4c6266' : '#1b5f6e';
  const hairCol = opts.dim ? '#6a607a' : '#4a2b73';
  const waveCol = opts.dim ? '#b6cdd6' : '#a8f2ff';
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 水面涟漪与浪花（水上单位不画陆地圆环）
  ctx.beginPath();
  ctx.ellipse(0, 1.4, 13.8, 4.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(54, 152, 186, 0.28)';
  ctx.fill();
  ctx.strokeStyle = waveCol;
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // 优雅弯曲的碧蓝珠光人鱼长尾与半透明扇形尾鳍
  ctx.beginPath();
  ctx.moveTo(-2.4, -9.8);
  ctx.quadraticCurveTo(-8.8, -6.4, -10.8, -1.0);
  ctx.quadraticCurveTo(-5.8, 2.2, 2.8, 1.2);
  ctx.quadraticCurveTo(6.4, -0.4, 3.2, -3.2);
  ctx.quadraticCurveTo(-1.8, -2.6, -4.2, -4.4);
  ctx.quadraticCurveTo(-2.6, -7.2, 2.4, -9.6);
  ctx.closePath();
  ctx.fillStyle = tailMid;
  ctx.fill();
  ctx.strokeStyle = tailDark;
  ctx.lineWidth = 0.62;
  ctx.stroke();
  // 舒展双瓣人鱼大尾鳍
  poly(ctx, [[-10.4, -1.2], [-15.8, -5.2], [-14.2, -0.4], [-16.0, 2.8], [-10.0, 0.4]], tailLit, m.edge, 0.48);
  poly(ctx, [[-10.2, -1.0], [-14.0, -3.4], [-12.8, -0.4], [-10.0, 0.0]], pal.lit);

  // 飘逸海紫波浪长发（后层）
  ctx.beginPath();
  ctx.moveTo(-1.8, -18.8);
  ctx.quadraticCurveTo(-6.8, -16.6, -8.2, -11.0);
  ctx.quadraticCurveTo(-5.6, -10.0, -6.4, -7.6);
  ctx.quadraticCurveTo(-2.6, -10.2, -1.6, -15.2);
  ctx.closePath();
  ctx.fillStyle = hairCol;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.46;
  ctx.stroke();

  // 优雅女性上身 + 阵营贝壳丝缎胸衣与腰鳍
  poly(ctx, [[-2.6, -10.8], [2.6, -10.6], [4.0, -7.8], [0.0, -8.8], [-4.0, -7.8]], pal.mid, m.edge, 0.46);
  poly(ctx, [[-2.4, -15.8], [2.4, -15.6], [1.9, -10.2], [-2.0, -10.4]], m.skinLit, m.edge, 0.48);
  poly(ctx, [[-2.4, -15.2], [2.4, -15.0], [2.0, -12.4], [0.0, -11.6], [-2.1, -12.6]], pal.mid, m.goldLit, 0.46);
  poly(ctx, [[-2.2, -15.0], [0.0, -15.0], [0.0, -11.8], [-2.0, -12.7]], pal.lit);

  // 纤细脖颈 + 精致面庞 + 珊瑚珍珠王冠
  const hx = 0.2;
  const hy = -18.2;
  poly(ctx, [[hx - 0.7, -17.0], [hx + 0.7, -17.0], [hx + 0.8, -15.4], [hx - 0.8, -15.4]], m.skinShade);
  poly(ctx, [
    [hx - 1.5, hy - 1.4], [hx + 1.5, hy - 1.4], [hx + 1.6, hy + 0.3],
    [hx + 0.7, hy + 1.7], [hx - 0.7, hy + 1.7], [hx - 1.6, hy + 0.3],
  ], m.skinLit, m.edge, 0.46);
  poly(ctx, [[hx - 1.8, hy - 0.8], [hx - 1.6, hy - 2.6], [hx + 0.4, hy - 3.0], [hx + 1.8, hy - 1.6], [hx + 1.6, hy - 0.8]], hairCol, m.edge, 0.44);
  // 珊瑚冠枝
  strokeSeg(ctx, hx - 1.2, hy - 2.2, hx - 2.8, hy - 4.6, pal.lit, 0.9);
  strokeSeg(ctx, hx, hy - 2.6, hx, hy - 5.2, m.goldLit, 0.95);
  strokeSeg(ctx, hx + 1.2, hy - 2.2, hx + 2.8, hy - 4.6, pal.lit, 0.9);

  // 优雅双臂扬起唤潮 + 拖人入海的螺旋水涡光环
  poly(ctx, [[-2.2, -15.2], [-3.4, -14.8], [-6.2, -13.0], [-5.2, -12.0]], m.skinLit, m.edge, 0.44);
  poly(ctx, [[2.0, -15.2], [3.2, -14.8], [6.8, -13.8], [6.0, -12.6]], m.skinLit, m.edge, 0.44);
  // 潮汐涡环光效（点题 drag-to-sea）
  ctx.beginPath();
  ctx.ellipse(9.4, -13.6, 3.6, 2.0, -0.25, 0, Math.PI * 2);
  ctx.strokeStyle = waveCol;
  ctx.lineWidth = 1.15;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(9.4, -13.6, 1.3, 0, Math.PI * 2);
  ctx.fillStyle = tailLit;
  ctx.fill();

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
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.2, 0.8, 7.2, 2.6);

  // 底部淡青召唤法阵圈
  ctx.beginPath();
  ctx.ellipse(0.4, 0.8, 8.2, 2.7, 0, 0, Math.PI * 2);
  ctx.strokeStyle = opts.dim ? 'rgba(130, 175, 190, 0.45)' : 'rgba(104, 214, 255, 0.62)';
  ctx.lineWidth = 0.78;
  ctx.stroke();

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
  for (const [ox, oy, col] of [
    [-8.2, -19.2, orbFire],
    [-6.2, -23.4, orbWater],
    [6.4, -23.4, orbAir],
    [-7.8, -13.6, orbEarth],
  ] as const) {
    ctx.beginPath();
    ctx.arc(ox, oy, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ox, oy, 1.35, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.38;
    ctx.stroke();
  }

  // 右臂握四叉元素圣杖 + 左臂抬起导引元素球
  const sx = 6.2;
  strokeSeg(ctx, sx - 0.5, 0.2, sx + 0.3, -21.8, m.edge, 2.05);
  strokeSeg(ctx, sx - 0.5, 0.2, sx + 0.3, -21.8, m.goldMid, 1.15);
  strokeSeg(ctx, sx - 2.0, -23.4, sx + 0.3, -21.0, m.goldLit, 0.85);
  strokeSeg(ctx, sx + 2.6, -23.4, sx + 0.3, -21.0, m.goldLit, 0.85);
  ctx.beginPath();
  ctx.arc(sx + 0.3, -23.4, 1.8, 0, Math.PI * 2);
  ctx.fillStyle = orbWater;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.42;
  ctx.stroke();

  poly(ctx, [[2.6, -15.0], [4.2, -14.6], [6.2, -12.0], [5.0, -11.2], [2.4, -13.6]], pal.lit, m.edge, 0.46);
  poly(ctx, [[-4.2, -15.0], [-2.6, -14.8], [-5.4, -13.4], [-6.4, -14.4]], pal.mid, m.edge, 0.46);

  ctx.restore();
}

/* =========================================================================
   8. 吸血鬼（vampire · 235 金 · 空 / 吸血）
   暗夜贵族吸血鬼领主：左右严格对称黑红蝠翼 + 高立绯红内衬礼服披风 + 苍白红眸贵族 + 血色细剑与血珠
   ========================================================================= */
function drawVampireWing(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, m: FantasyEra2Mat, side: -1 | 1): void {
  const s = side === -1 ? 1.0 : 0.93;
  const ox = side * 2.2;
  const oy = -14.8;
  const wx = side * 5.2 * s;
  const wy = -26.4;
  const tx = side * 16.4 * s;
  const ty = -21.8;

  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(side * 6.0 * s, -20.8);
  ctx.lineTo(wx, wy);
  ctx.quadraticCurveTo((wx + tx) * 0.5, wy - 0.8, tx, ty);
  ctx.quadraticCurveTo(tx - side * 2.8 * s, ty + 3.8, tx - side * 2.6 * s, ty + 6.4);
  ctx.quadraticCurveTo(tx - side * 6.2 * s, ty + 6.0, tx - side * 6.6 * s, ty + 8.8);
  ctx.quadraticCurveTo(ox + side * 2.6 * s, oy - 0.2, ox + side * 0.4, oy + 1.2);
  ctx.closePath();
  ctx.fillStyle = side === -1 ? '#3b242c' : '#26151c';
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  strokeSeg(ctx, wx, wy, tx - side * 0.4, ty + 0.4, side === -1 ? pal.lit : pal.mid, 0.72);
  strokeSeg(ctx, wx, wy, tx - side * 2.8 * s, ty + 6.0, m.edgeSoft, 0.52);
}

function paintVampire(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const pale = opts.dim ? '#c8c4c2' : '#ebe4e0';
  const blood = opts.dim ? '#a66d6d' : '#e62e42';
  ctx.save();
  ctx.scale(opts.facing, 1);

  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.8, sy, 9.4, 3.2, opts.airborne ? 0.22 : 0.34);

  // 1. 背后左右严格对称展开的黑红蝠翼
  drawVampireWing(ctx, pal, m, 1);
  drawVampireWing(ctx, pal, m, -1);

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
  poly(ctx, [[1.8, -15.6], [3.2, -15.2], [5.8, -13.0], [4.6, -12.0]], '#2b2029', m.edge, 0.44);
  strokeSeg(ctx, 4.4, -11.8, 12.6, -18.4, m.edge, 1.55);
  strokeSeg(ctx, 4.4, -11.8, 12.6, -18.4, blood, 0.78);
  strokeSeg(ctx, 3.8, -13.4, 5.8, -11.0, m.goldLit, 0.9);

  poly(ctx, [[-3.4, -15.4], [-2.0, -15.2], [-5.2, -12.8], [-6.2, -13.8]], '#211820', m.edge, 0.44);
  ctx.beginPath();
  ctx.arc(-6.4, -14.8, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(230, 46, 66, 0.32)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-6.4, -14.8, 1.15, 0, Math.PI * 2);
  ctx.fillStyle = blood;
  ctx.fill();

  ctx.restore();
}

/* =========================================================================
   9. 机关傀儡（clockwork-golem · 245 金 · 9甲 / 机械 / 盾墙）
   黄铜锻铁蒸汽机关魔像：胸口发光齿轮核心 + 对称双烟囱铜肩 + 独眼暖镜 + 蒸汽重锤与铆钉铁盾
   ========================================================================= */
function paintClockworkGolem(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const coreGlow = opts.dim ? '#b5d0d4' : '#64f0ff';
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.2, 1.0, 9.6, 3.6);

  // 对称双铜蒸汽排气烟囱（肩背矗立）
  poly(ctx, [[-5.6, -18.6], [-3.8, -18.6], [-4.0, -24.4], [-5.8, -24.4]], m.goldMid, m.edge, 0.48);
  poly(ctx, [[3.8, -18.6], [5.6, -18.6], [5.8, -24.4], [4.0, -24.4]], m.goldMid, m.edge, 0.48);
  ctx.fillStyle = 'rgba(240, 246, 250, 0.55)';
  ctx.beginPath();
  ctx.arc(-5.0, -25.6, 1.4, 0, Math.PI * 2);
  ctx.arc(5.0, -25.6, 1.4, 0, Math.PI * 2);
  ctx.fill();

  // 粗壮活塞铁腿与厚铜足
  poly(ctx, [[-4.8, -9.8], [-1.2, -9.8], [-1.8, -0.4], [-5.2, -0.4]], m.steelShade, m.edge, 0.56);
  poly(ctx, [[1.2, -9.8], [4.8, -9.6], [5.2, -0.2], [1.8, -0.2]], m.steelMid, m.edge, 0.56);
  poly(ctx, [[-5.6, -2.4], [-1.4, -2.4], [-1.4, 0.8], [-5.8, 0.8]], m.goldMid, m.edge, 0.48);
  poly(ctx, [[1.4, -2.4], [5.6, -2.4], [5.8, 0.9], [1.4, 0.9]], m.goldLit, m.edge, 0.48);

  // 铆钉黄铜锻铁厚实方躯 + 阵营护腰板 + 发光机关齿轮核心
  poly(ctx, [[-5.2, -10.8], [5.2, -10.6], [5.6, -7.2], [-5.4, -7.4]], pal.mid, m.goldLit, 0.52);
  poly(ctx, [[-5.8, -19.2], [5.8, -19.0], [5.2, -10.2], [-5.4, -10.4]], m.goldMid, m.edge, 0.62);
  poly(ctx, [[-5.4, -19.0], [0.4, -18.9], [0.2, -10.4], [-5.1, -10.5]], m.goldLit);
  // 胸口齿轮发光炉心
  ctx.beginPath();
  ctx.arc(0.0, -14.8, 3.0, 0, Math.PI * 2);
  ctx.fillStyle = m.ironDark;
  ctx.fill();
  ctx.strokeStyle = m.steelLit;
  ctx.lineWidth = 0.85;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0.0, -14.8, 1.7, 0, Math.PI * 2);
  ctx.fillStyle = coreGlow;
  ctx.fill();

  // 实心机械颈环 + 铆钉圆顶铁头与独眼琥珀镜片
  poly(ctx, [[-2.0, -20.0], [2.0, -20.0], [2.2, -18.6], [-2.2, -18.6]], m.ironDark);
  poly(ctx, [[-2.6, -23.0], [2.6, -23.0], [3.0, -19.6], [-3.0, -19.6]], m.steelMid, m.edge, 0.56);
  ctx.beginPath();
  ctx.arc(0.4, -21.2, 1.2, 0, Math.PI * 2);
  ctx.fillStyle = m.goldLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.42;
  ctx.stroke();

  // 右机械重锤拳臂 + 左机械铆钉盾臂
  poly(ctx, [[4.8, -18.0], [7.2, -17.6], [9.2, -10.6], [6.4, -10.0]], m.steelLit, m.edge, 0.54);
  poly(ctx, [[5.8, -11.4], [10.4, -11.0], [10.0, -7.2], [5.6, -7.6]], m.goldLit, m.edge, 0.54);

  poly(ctx, [[-7.4, -17.8], [-5.0, -17.6], [-6.2, -11.0], [-8.6, -11.6]], m.steelShade, m.edge, 0.54);
  poly(ctx, [[-9.6, -16.0], [-4.8, -15.8], [-5.2, -7.2], [-9.4, -7.6]], m.steelMid, m.goldLit, 0.82);
  poly(ctx, [[-8.6, -14.4], [-5.8, -14.2], [-6.0, -8.8], [-8.4, -9.0]], pal.mid);

  ctx.restore();
}

/* =========================================================================
   10. 九头蛇（hydra · 360 金 · 115血 / 强再生 / 攻城大师）
   沼泽多头九头蛇巨兽：四足碧绿厚鳞龙躯 + 阵营铁刺颈环 + 对称扇形昂起五条蛇龙颈与凶悍五首
   ========================================================================= */
function paintHydra(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const hLit = opts.dim ? '#96ab9b' : '#58b37b';
  const hMid = opts.dim ? '#718576' : '#318556';
  const hDark = opts.dim ? '#4a594e' : '#1b5437';
  const belly = opts.dim ? '#c2bc9e' : '#dcd299';
  const eyeGold = opts.dim ? '#d1c18e' : '#ffe14c';
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 0.8, 1.4, 13.6, 5.0, 0.35);

  // 粗长卷尾
  ctx.beginPath();
  ctx.moveTo(-8.2, -7.2);
  ctx.quadraticCurveTo(-15.6, -6.2, -16.8, -1.2);
  ctx.quadraticCurveTo(-13.8, 0.2, -8.4, -4.2);
  ctx.closePath();
  ctx.fillStyle = hDark;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.56;
  ctx.stroke();

  // 远侧前后双粗鳞腿
  poly(ctx, [[-7.6, -5.8], [-4.8, -5.8], [-6.6, -0.4], [-8.8, -0.6]], hDark, m.edge, 0.52);
  poly(ctx, [[3.8, -5.8], [6.6, -5.8], [8.6, -0.8], [6.2, -0.4]], hDark, m.edge, 0.52);

  // 厚重饱满鳞甲巨躯 + 淡黄腹甲 + 阵营战甲鞍带
  ctx.beginPath();
  ctx.ellipse(-0.6, -7.4, 9.6, 5.4, -0.06, 0, Math.PI * 2);
  ctx.fillStyle = hMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.64;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-0.4, -5.4, 7.6, 2.4, -0.04, 0, Math.PI);
  ctx.fillStyle = belly;
  ctx.fill();
  // 阵营铁刺胸背鞍带（醒目敌我辨识）
  poly(ctx, [[-5.0, -12.4], [3.6, -12.2], [3.2, -6.6], [-5.2, -6.8]], pal.mid, m.goldLit, 0.54);
  poly(ctx, [[-4.6, -12.2], [-0.4, -12.1], [-0.6, -6.8], [-4.8, -6.9]], pal.lit);

  // 近侧前后强健爪腿
  poly(ctx, [[-6.0, -5.4], [-3.2, -5.4], [-4.4, 1.2], [-6.8, 1.2]], hLit, m.edge, 0.54);
  poly(ctx, [[4.6, -5.4], [7.4, -5.4], [8.8, 1.2], [6.2, 1.2]], hLit, m.edge, 0.54);

  // 对称扇形昂起的 5 条蛇龙长颈与凶悍角首（从后到前层次绘制，一眼辨识九头蛇！）
  const heads: ReadonlyArray<{ bx: number; by: number; cx: number; cy: number; hx: number; hy: number; col: string; dir: number }> = [
    { bx: -1.4, by: -11.2, cx: -7.8, cy: -17.4, hx: -11.4, hy: -21.8, col: hDark, dir: -1 },
    { bx: 0.4, by: -11.6, cx: -3.4, cy: -19.8, hx: -5.4, hy: -25.4, col: hMid, dir: -0.6 },
    { bx: 2.0, by: -11.8, cx: 2.2, cy: -21.6, hx: 1.6, hy: -27.8, col: hLit, dir: 0.2 },
    { bx: 3.6, by: -11.4, cx: 7.4, cy: -19.8, hx: 8.6, hy: -25.0, col: hMid, dir: 0.8 },
    { bx: 5.0, by: -10.8, cx: 10.6, cy: -16.8, hx: 13.6, hy: -20.4, col: hLit, dir: 1 },
  ];

  for (const h of heads) {
    ctx.beginPath();
    ctx.moveTo(h.bx, h.by);
    ctx.quadraticCurveTo(h.cx, h.cy, h.hx, h.hy);
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = h.col;
    ctx.lineWidth = 2.05;
    ctx.stroke();

    // 凶悍蛇龙首 + 颈鳍 + 亮金竖瞳
    const sgn = h.dir >= 0 ? 1 : -1;
    poly(ctx, [
      [h.hx - sgn * 1.6, h.hy - 1.4],
      [h.hx + sgn * 1.2, h.hy - 1.8],
      [h.hx + sgn * 3.8, h.hy - 0.2],
      [h.hx + sgn * 2.6, h.hy + 1.4],
      [h.hx - sgn * 1.4, h.hy + 1.2],
    ], h.col, m.edge, 0.48);
    // 脑后阵营小棘鳍
    poly(ctx, [[h.hx - sgn * 1.0, h.hy - 1.4], [h.hx - sgn * 3.2, h.hy - 3.2], [h.hx - sgn * 1.4, h.hy + 0.2]], pal.lit);
    ctx.fillStyle = eyeGold;
    ctx.fillRect(h.hx + sgn * 0.8 - 0.35, h.hy - 0.8, 0.8, 0.55);
  }

  ctx.restore();
}

/* =========================================================================
   11. 不死鸟（phoenix · 480 金 · 时代 4 英雄 · 空 / 重生 / 烈焰俯冲）
   璀璨浴火神鸟：左右严格对称展翼多层火焰金羽 + 三条炽焰长尾羽 + 皇冠火凤首 + 地面暖焰飞影
   ========================================================================= */
function drawPhoenixWing(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, m: FantasyEra2Mat, side: -1 | 1): void {
  const s = side === -1 ? 1.0 : 0.94;
  const ox = side * 2.2;
  const oy = -15.4;
  const ax = side * 7.8 * s;
  const ay = -23.6;
  const tx = side * 20.6 * s;
  const ty = -25.8;

  const grad = ctx.createLinearGradient(ox, oy, tx, ty);
  grad.addColorStop(0, '#fff49c');
  grad.addColorStop(0.45, '#ff9824');
  grad.addColorStop(1, '#d92f1a');

  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.quadraticCurveTo(side * 4.2 * s, -21.6, ax, ay);
  ctx.quadraticCurveTo(side * 14.0 * s, -27.2, tx, ty);
  // 5 瓣飘逸炽焰飞羽梢
  ctx.lineTo(side * 17.6 * s, -21.4);
  ctx.lineTo(side * 19.2 * s, -20.6);
  ctx.lineTo(side * 15.0 * s, -17.4);
  ctx.lineTo(side * 16.4 * s, -16.6);
  ctx.lineTo(side * 11.4 * s, -14.0);
  ctx.lineTo(side * 12.2 * s, -13.2);
  ctx.lineTo(side * 7.2 * s, -11.6);
  ctx.quadraticCurveTo(ox + side * 1.8 * s, oy + 1.0, ox, oy + 1.6);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.5;
  ctx.stroke();

  // 内层亮金覆羽与阵营肩羽
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.quadraticCurveTo(side * 7.2 * s, -22.2, side * 14.8 * s, -23.4);
  ctx.quadraticCurveTo(side * 9.0 * s, -17.8, ox, oy + 1.2);
  ctx.closePath();
  ctx.fillStyle = side === -1 ? '#ffe875' : '#ffb838';
  ctx.fill();
  strokeSeg(ctx, ox + side * 0.6, oy - 0.6, ax, ay + 0.6, pal.lit, 1.0);
}

function paintPhoenix(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const f1 = opts.dim ? '#e0d2a8' : '#fff59c';
  const f2 = opts.dim ? '#c29e74' : '#ff9624';
  const f3 = opts.dim ? '#966858' : '#d6301a';
  ctx.save();
  ctx.scale(opts.facing, 1);

  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.8, sy, 11.6, 3.8, opts.airborne ? 0.22 : 0.34);

  // 浴火淡金神光外晕
  ctx.beginPath();
  ctx.arc(0, -15.6, 10.5, 0, Math.PI * 2);
  ctx.fillStyle = opts.dim ? 'rgba(210, 185, 130, 0.16)' : 'rgba(255, 174, 52, 0.22)';
  ctx.fill();

  // 1. 飘逸三条炽焰凤凰长尾羽（下垂飘舞）
  for (const [dx, len, col] of [[-2.6, 11.2, f3], [0.0, 13.4, f2], [2.6, 11.2, f3]] as const) {
    ctx.beginPath();
    ctx.moveTo(dx * 0.5, -10.0);
    ctx.quadraticCurveTo(dx * 2.0, -5.2, dx * 1.4, -10.0 + len);
    ctx.quadraticCurveTo(dx * 0.4, -5.0, dx * 0.2, -10.0);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = f1;
    ctx.lineWidth = 0.45;
    ctx.stroke();
  }

  // 2. 背后左右严格对称的宏伟炽焰神鸟双翼
  drawPhoenixWing(ctx, pal, m, 1);
  drawPhoenixWing(ctx, pal, m, -1);

  // 3. 修长优雅火凤胸躯 + 阵营金纹胸徽 + 金爪
  const bodyGrad = ctx.createLinearGradient(0, -21, 0, -9);
  bodyGrad.addColorStop(0, f1);
  bodyGrad.addColorStop(0.55, f2);
  bodyGrad.addColorStop(1, f3);
  ctx.beginPath();
  ctx.ellipse(0.0, -14.6, 3.4, 5.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.52;
  ctx.stroke();
  // 胸口阵营宝石纹章
  poly(ctx, [[0.0, -17.0], [2.0, -14.6], [0.0, -12.2], [-2.0, -14.6]], pal.mid, m.goldLit, 0.5);
  // 双金爪
  strokeSeg(ctx, -1.4, -10.0, -2.4, -7.8, m.goldLit, 0.85);
  strokeSeg(ctx, 1.4, -10.0, 2.4, -7.8, m.goldLit, 0.85);

  // 4. 高昂凤首 + 璀璨三翎黄金凤冠
  const hx = 0.2;
  const hy = -21.2;
  poly(ctx, [[-1.3, -19.6], [1.3, -19.6], [1.5, -17.8], [-1.5, -17.8]], f2);
  ctx.beginPath();
  ctx.arc(hx, hy, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = f1;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.48;
  ctx.stroke();
  // 锐利金喙与三根飘逸冠羽
  poly(ctx, [[hx + 1.4, hy - 0.6], [hx + 4.4, hy + 0.2], [hx + 1.4, hy + 0.9]], m.goldLit, m.edge, 0.42);
  strokeSeg(ctx, hx - 0.8, hy - 2.0, hx - 4.0, hy - 5.2, f2, 1.15);
  strokeSeg(ctx, hx, hy - 2.2, hx - 1.2, hy - 6.4, f1, 1.15);
  strokeSeg(ctx, hx + 0.8, hy - 2.0, hx + 2.2, hy - 5.6, f3, 1.05);

  ctx.restore();
}

/* =========================================================================
   12. 刺客大师（assassin-master · 430 金 · 时代 4 英雄 · 收割 / 隐匿）
   暗影宗师英雄：黑银叠层刺客大衣 + 双尾飘飞阵营围巾 + 银金半面具兜帽 + 双持寒光月牙影刃
   ========================================================================= */
function paintAssassinMaster(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const bladeGlow = opts.dim ? '#b6cdd6' : '#aef2ff';
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.2, 0.8, 7.6, 2.6, 0.32);

  // 脚下暗影雾环（呼应隐匿英雄气质）
  ctx.beginPath();
  ctx.ellipse(0.4, 0.6, 8.2, 2.5, 0, 0, Math.PI * 2);
  ctx.strokeStyle = opts.dim ? 'rgba(95, 110, 125, 0.45)' : 'rgba(130, 175, 225, 0.58)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // 双尾飞扬阵营长围巾（比普通刺客更飘逸修长！）
  ctx.beginPath();
  ctx.moveTo(-1.0, -17.2);
  ctx.quadraticCurveTo(-7.2, -20.2, -13.2, -16.4);
  ctx.quadraticCurveTo(-9.8, -14.8, -12.0, -12.4);
  ctx.quadraticCurveTo(-6.6, -14.4, -1.2, -14.6);
  ctx.closePath();
  ctx.fillStyle = pal.mid;
  ctx.fill();
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 0.48;
  ctx.stroke();

  // 疾掠双腿（实心连至风衣下摆 -10.4）
  poly(ctx, [[-2.6, -10.4], [-0.4, -10.4], [-5.2, -0.4], [-6.8, -0.8]], m.ironDark, m.edge, 0.54);
  poly(ctx, [[0.2, -10.2], [2.6, -10.0], [5.4, -0.2], [3.2, -0.2]], m.steelShade, m.edge, 0.54);

  // 黑银鎏金长摆大衣与修身胸铠
  const lean = 1.4;
  poly(ctx, [[-3.4, -10.8], [3.2, -10.4], [4.2, -4.4], [-4.6, -5.0]], '#1b1e24', m.goldMid, 0.52);
  poly(ctx, [[-3.0 + lean, -17.2], [3.0 + lean, -16.6], [2.8, -9.8], [-3.0, -10.0]], '#22262e', m.edge, 0.58);
  poly(ctx, [[-2.6 + lean, -16.8], [0.4 + lean, -16.6], [0.2, -10.0], [-2.7, -10.1]], m.steelShade);
  poly(ctx, [[-2.8, -10.8], [2.8, -10.5], [2.8, -9.4], [-2.8, -9.7]], pal.lit);
  // 鎏金对称轻肩甲
  poly(ctx, [[-4.0 + lean, -17.2], [-1.2 + lean, -17.4], [-1.4 + lean, -15.0], [-4.0 + lean, -15.2]], m.steelLit, m.goldLit, 0.46);
  poly(ctx, [[1.2 + lean, -17.0], [4.0 + lean, -16.6], [3.8 + lean, -14.6], [1.2 + lean, -14.8]], m.steelMid, m.goldLit, 0.46);

  // 实心高领 + 银金半面具刺客宗师尖兜帽 + 寒冰双目
  const hx = lean + 0.5;
  const hy = -19.2;
  drawFaceNeck(ctx, m, hx, hy);
  poly(ctx, [[hx - 1.8, hy - 0.2], [hx + 1.8, hy - 0.2], [hx + 1.5, hy + 2.0], [hx - 1.5, hy + 2.0]], m.steelLit, m.edge, 0.44);
  poly(ctx, [
    [hx - 2.8, hy + 0.8], [hx - 2.6, hy - 2.8], [hx + 0.3, hy - 4.0], [hx + 2.4, hy - 1.8], [hx + 2.0, hy - 0.4], [hx - 1.2, hy - 0.6],
  ], '#1b1e24', m.goldLit, 0.52);
  ctx.fillStyle = bladeGlow;
  ctx.fillRect(hx - 0.6, hy - 0.4, 0.8, 0.5);
  ctx.fillRect(hx + 0.6, hy - 0.4, 0.8, 0.5);

  // 双臂交叉反握寒光月牙影刃（长刃流光）
  poly(ctx, [[1.8 + lean, -15.8], [3.4 + lean, -15.2], [6.4, -13.0], [5.2, -11.8]], m.steelMid, m.edge, 0.48);
  poly(ctx, [[5.4, -12.8], [14.4, -17.6], [12.4, -14.4], [5.8, -11.6]], bladeGlow, m.edge, 0.48);
  poly(ctx, [[-3.0 + lean, -15.4], [-1.4 + lean, -15.2], [-4.8, -11.8], [-6.0, -12.8]], m.steelShade, m.edge, 0.48);
  poly(ctx, [[-5.2, -12.6], [-13.4, -9.2], [-10.8, -7.8], [-4.6, -11.4]], bladeGlow, m.edge, 0.48);

  ctx.restore();
}

/* =========================================================================
   13. 神圣骑士长（holy-knight-lord · 470 金 · 时代 4 英雄 · 14甲/170血/圣旗）
   白金堡垒圣骑宗师：翼状鎏金重肩甲 + 烈日金光环 + 左持巨型教堂金十字塔盾 + 右立高耸「圣旗」大王旗
   ========================================================================= */
function paintHolyKnightLord(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 1.0, 9.2, 3.5, 0.36);

  // 1. 标志性高耸「圣旗」大旗杆与迎风烈日金边阵营巨旗（1x 实战一眼认出圣旗英雄！）
  strokeSeg(ctx, 6.2, 0.8, 7.6, -30.8, m.edge, 2.35);
  strokeSeg(ctx, 6.2, 0.8, 7.6, -30.8, m.goldLit, 1.3);
  // 旗顶圣日十字枪尖
  poly(ctx, [[6.8, -30.6], [7.6, -33.6], [8.4, -30.6]], m.goldLit, m.edge, 0.44);
  strokeSeg(ctx, 5.8, -31.2, 9.4, -31.2, m.goldLit, 0.9);
  // 宽阔飘扬圣旗旗面
  poly(ctx, [
    [7.4, -29.8], [-4.2, -29.2], [-2.2, -25.4], [-4.6, -21.8], [7.0, -22.8],
  ], pal.mid, m.goldLit, 0.72);
  poly(ctx, [[7.2, -29.4], [1.4, -29.2], [1.6, -22.6], [6.8, -23.0]], pal.lit);
  strokeSeg(ctx, 2.2, -28.4, 2.2, -23.6, m.goldLit, 0.85);
  strokeSeg(ctx, 0.0, -26.0, 4.4, -26.0, m.goldLit, 0.85);

  // 2. 宽大圣白金边长披风
  poly(ctx, [[-4.4, -18.8], [-8.8, -9.2], [-7.2, -0.6], [4.4, -1.0], [4.8, -18.0]], pal.shade, m.goldLit, 0.56);

  // 3. 极厚重白金全钢护腿（实心连至战裙 -11.2）
  poly(ctx, [[-3.8, -11.2], [-0.8, -11.2], [-1.8, -0.2], [-4.6, -0.4]], m.steelShade, m.edge, 0.56);
  poly(ctx, [[0.8, -11.2], [3.8, -11.0], [4.6, 0.0], [1.6, 0.0]], m.steelLit, m.edge, 0.56);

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
