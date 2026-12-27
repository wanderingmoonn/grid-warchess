/**
 * 时代军备（era-arms）· 时代 5（机械化时代）扩展兵种斜俯视 3D 微缩绘制（步兵 / 车辆 / 工事篇，7 个）
 * 与整代 13 个单位的注册表 `ERA5_MOD_UNIT_SPECS`。
 *
 * 与 E5 本体 `angled-units-era5.ts` 保持同一军绿钢盔 + 粗粝暖灰混凝土材质体系，不改动本体任何像素。
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import {
  drawE5Head,
  drawE5SoldierLegs,
  e5Poly,
  e5Seg,
  e5Shadow,
  getEra5ModMat,
  paintModAtGun,
  paintModDestroyer,
  paintModFlak,
  paintModHeavyMortar,
  paintModHeavyTank,
  paintModSpg,
} from './angled-units-era5-mod-a.ts';
import { breathe, flutter, settle } from './idle.ts';
import { reactRank } from './combat-reaction.ts';
import { trainGun, wheelMark } from './combat-steam.ts';
import { headlight } from './combat-modern.ts';

/* =========================================================================
   7. 伞兵（mod_paratrooper · 374 金 · 攻 48 · 射程 4 · 移 4）：
   空降着陆姿态——顶部巨大饱满伞衣（阵营扇片 + 军白/卡其拼幅）+ 清晰放射伞绳
   + 空中悬垂端冲锋枪屈膝备降的空降兵 + 地面小投影体现腾空高度！
   ========================================================================= */
function paintModParatrooper(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra5ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 地面低暗圆影（与悬空双脚拉开间距，一眼读出空降高度！）
  e5Shadow(ctx, 0.4, 2.2, 7.4, 2.5);

  // 伞兵在伞绳下摆动，地面投影留在原处。阵亡时伞绳松弛，伞衣向下收拢。
  const step = opts.reaction ? undefined : opts.march?.front;
  const drift = step ? Math.sin(step.phase * 0.38) * step.weight : (opts.idle?.sway ?? 0) * 0.56;
  const fold = opts.reaction?.fatal ? Math.min(1, opts.reaction.t * 1.48) : 0;
  const sway = 0.17 * drift;
  ctx.translate(0, -3.4 * (step?.weight ?? 0) + 0.62 * (opts.idle?.breath ?? 0));
  const anchor = -15.4;

  // 空中悬垂空降兵（位于伞衣正下方，双腿微屈准备触地 + 胸挂冲锋枪）
  ctx.save();
  settle(ctx, 0, anchor, sway);
  ctx.translate(0.4, -2.0);
  ctx.scale(0.82, 0.82);

  // 屈膝伞兵裤与跳伞皮靴
  ctx.save();
  settle(ctx, -1, -6.4, -0.21 * drift);
    e5Poly(ctx, [[-2.0, -6.4], [-0.4, -6.4], [-2.6, -2.6], [-4.0, -3.0]], m.oliveShade, m.edge, 0.5);
    e5Poly(ctx, [[-4.0, -3.0], [-2.6, -2.6], [-1.6, 0.2], [-3.2, 0.0]], m.gunDark);
  ctx.restore();
  ctx.save();
  settle(ctx, 1, -6.4, 0.18 * drift);
    e5Poly(ctx, [[0.0, -6.2], [1.9, -6.2], [3.2, -2.4], [1.5, -2.8]], m.oliveMid, m.edge, 0.5);
    e5Poly(ctx, [[1.5, -2.8], [3.2, -2.4], [2.4, 0.6], [0.8, 0.4]], m.gunDark);
  ctx.restore();

  // 伞兵跳伞服上衣 + 白色伞具背带 X 交叉 + 阵营肩块
  e5Poly(ctx, [[-2.7, -12.8], [2.7, -12.6], [2.6, -6.0], [-2.6, -6.2]], m.oliveMid, m.edge, 0.58);
  e5Poly(ctx, [[-2.5, -12.6], [0.2, -12.5], [0.1, -6.2], [-2.4, -6.3]], m.oliveLit);
  e5Poly(ctx, [[-2.7, -12.8], [2.7, -12.6], [2.5, -10.8], [-2.6, -11.0]], pal.mid);
  e5Seg(ctx, -2.2, -12.6, 2.0, -6.6, m.canopyWhite, 0.85);
  e5Seg(ctx, 2.2, -12.4, -2.0, -6.6, m.canopyWhite, 0.85);
  drawE5Head(ctx, pal, m, 0.3, -15.4);

  // 胸前斜端冲锋枪（弯弹匣）+ 上举拉伞带手臂
  ctx.save();
  settle(ctx, 0, -9.8, opts.pose?.turn ?? 0);
  ctx.translate(-0.8 * (opts.pose?.kick ?? 0), 0);
    e5Seg(ctx, -1.6, -9.8, 7.6, -11.0, m.edge, 2.1);
    e5Seg(ctx, -1.6, -9.8, 7.6, -11.0, m.gunMid, 1.15);
    e5Seg(ctx, 3.6, -10.4, 4.4, -7.8, m.gunDark, 1.2);
  ctx.restore();
  e5Seg(ctx, -2.4, -12.2, -3.4, -16.8, m.oliveLit, 1.6);
  e5Seg(ctx, 2.4, -12.0, 3.4, -16.6, m.oliveMid, 1.6);
  ctx.restore();

  // 放射状高张力白色伞绳（从伞兵双肩拉至巨大伞衣边缘，6 根清晰透视）
  const sxL = -2.2;
  const sxR = 2.8;
  const syShoulder = anchor;
  const wind = (opts.idle?.wind ?? 0) * 0.48 - 0.95 * drift;
  const width = 1 - 0.52 * fold;
  const height = 1 - 0.66 * fold;
  for (const [rx, ry, isRight] of [
    [-11.8, -22.2, false],
    [-7.4, -21.2, false],
    [-2.4, -21.0, false],
    [2.8, -21.0, true],
    [7.8, -21.2, true],
    [12.2, -22.2, true],
  ] as const) {
    e5Seg(ctx, (isRight ? sxR : sxL) * Math.cos(sway), syShoulder + (isRight ? sxR : sxL) * Math.sin(sway), rx * width + wind, (ry - anchor) * height + anchor + 3 * fold, m.canopyShade, 0.72);
  }

  ctx.translate(wind, anchor + 3 * fold);
  ctx.scale(width, height);
  ctx.translate(0, -anchor);
  // 巨大饱满拱形降落伞主伞衣（剪影主体，1× 棋盘一眼识别空降兵！）
  // 伞内深影腹腔
  ctx.beginPath();
  ctx.ellipse(0.2, -22.0, 12.6, 2.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.oliveDark;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // 伞衣大拱顶底形
  ctx.beginPath();
  ctx.moveTo(-12.6, -22.2);
  ctx.bezierCurveTo(-12.4, -33.6, 12.8, -33.6, 13.0, -22.2);
  ctx.quadraticCurveTo(0.2, -24.6, -12.6, -22.2);
  ctx.closePath();
  ctx.fillStyle = m.canopyWhite;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.78;
  ctx.stroke();

  // 伞衣立体分幅拼片（左中右阵营主色扇片 + 军白高光扇片 + 伞缘阴影）
  // 左侧阵营扇片
  ctx.beginPath();
  ctx.moveTo(-12.4, -22.3);
  ctx.bezierCurveTo(-11.4, -30.2, -5.0, -31.8, 0.2, -31.4);
  ctx.bezierCurveTo(-4.8, -29.2, -7.2, -26.2, -7.6, -22.8);
  ctx.closePath();
  ctx.fillStyle = pal.lit;
  ctx.fill();

  // 中央高光白/浅阵营脊片 + 右侧阵营扇片
  ctx.beginPath();
  ctx.moveTo(-2.6, -23.3);
  ctx.bezierCurveTo(-2.2, -28.0, -0.8, -31.2, 0.2, -31.4);
  ctx.bezierCurveTo(1.6, -31.2, 3.0, -28.0, 3.4, -23.3);
  ctx.closePath();
  ctx.fillStyle = pal.mid;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(7.8, -22.8);
  ctx.bezierCurveTo(7.4, -26.6, 4.6, -29.8, 0.2, -31.4);
  ctx.bezierCurveTo(5.8, -31.6, 11.8, -29.6, 12.8, -22.3);
  ctx.closePath();
  ctx.fillStyle = pal.shade;
  ctx.fill();

  // 伞片缝线骨架与顶部通气孔帽
  for (const bx of [-7.6, -2.6, 3.4, 7.8]) {
    ctx.beginPath();
    ctx.moveTo(0.2, -31.4);
    ctx.quadraticCurveTo(bx * 0.65, -28.6, bx, -23.0);
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.52;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.ellipse(0.2, -31.0, 2.2, 0.75, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.canopyShade;
  ctx.fill();

  ctx.restore();
}

/* =========================================================================
   8. 布雷车（minelayer-truck · 286 金 · 攻 17 · 甲 7 · 移 4）：
   装甲军用布雷卡车——前部斜装甲驾驶室（带防弹窗缝 + 阵营车门条）+ 三轴大轮胎
   + 敞开钢后斗码放圆盘反坦克地雷（配醒目黄铜引信）+ 车尾斜下布雷滑槽正在滚落一枚地雷！
   ========================================================================= */
function paintMinelayerTruck(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra5ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  e5Shadow(ctx, 0.4, 2.2, 14.4, 4.8);

  // 车底钢梁大架
  e5Poly(ctx, [[-11.8, -1.6], [12.0, -4.4], [12.8, -1.0], [-11.2, 2.2]], m.gunDark, m.edge, 0.65);

  const lifting = opts.march || opts.combat;
  if (lifting) {
    ctx.save();
    settle(ctx, -10, -3, 0.82 * (opts.march?.front.weight ?? opts.pose?.joints?.front.strike ?? 0));
  }
  // 车尾标志性「斜向布雷钢滑槽」+ 刚落地的反坦克圆盘地雷（一秒认出布雷车！）
  e5Poly(ctx, [[-16.4, 2.4], [-11.0, -3.2], [-9.2, -2.2], [-14.2, 3.4]], m.steelMid, m.edge, 0.6);
  e5Seg(ctx, -15.8, 2.6, -10.8, -2.8, m.dozerLit, 0.9);
  // 刚布放落地的圆盘反坦克地雷
  ctx.beginPath();
  ctx.ellipse(-15.2, 3.2, 2.3, 1.1, 0.1, 0, Math.PI * 2);
  ctx.fillStyle = m.oliveMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.55;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-15.2, 3.0, 0.85, 0.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.dozerLit;
  ctx.fill();
  if (lifting) ctx.restore();

  // 敞开式重钢布雷车斗（后半部）+ 满载圆盘反坦克地雷堆！
  e5Poly(ctx, [[-11.4, -2.4], [-11.4, -8.2], [2.4, -9.8], [2.4, -3.8]], m.oliveShade, m.edge, 0.66);
  e5Poly(ctx, [[-11.2, -8.2], [-4.8, -11.4], [5.8, -12.6], [2.4, -9.8]], m.oliveDark, m.edge, 0.58);
  // 车斗内整齐堆叠的 5 枚圆盘反坦克地雷（黄铜引信帽）
  for (const [mx, my] of [[-7.6, -9.0], [-4.4, -9.4], [-1.2, -9.8], [-6.2, -10.4], [-2.8, -10.8]] as const) {
    ctx.beginPath();
    ctx.ellipse(mx, my, 2.2, 1.05, -0.08, 0, Math.PI * 2);
    ctx.fillStyle = m.steelMid;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(mx, my - 0.2, 0.8, 0.38, 0, 0, Math.PI * 2);
    ctx.fillStyle = m.dozerLit;
    ctx.fill();
  }
  // 车斗近侧装甲挡板 + 阵营标识带 + 黑黄工程警戒斜纹
  e5Poly(ctx, [[-11.4, -2.2], [-11.4, -7.8], [2.6, -9.4], [2.6, -3.8]], m.oliveMid, m.edge, 0.68);
  e5Poly(ctx, [[-11.0, -6.2], [2.2, -7.8], [2.2, -5.6], [-11.0, -4.0]], pal.mid);
  e5Poly(ctx, [[-10.8, -6.1], [-4.4, -6.9], [-4.4, -4.8], [-10.8, -4.0]], pal.lit);
  // 尾部警戒黄标
  e5Poly(ctx, [[-11.4, -7.6], [-9.2, -7.8], [-9.2, -3.8], [-11.4, -3.6]], m.dozerMid, m.edge, 0.45);

  // 前部装甲驾驶室 + 倾角引擎盖 + 防弹百叶观测窗
  e5Poly(ctx, [[2.6, -3.8], [2.6, -12.6], [8.8, -13.0], [10.4, -8.8], [13.8, -7.8], [14.2, -3.8], [2.6, -2.4]], m.oliveMid, m.edge, 0.72);
  e5Poly(ctx, [[2.8, -12.4], [8.6, -12.8], [6.8, -10.8], [2.8, -10.4]], m.oliveLit);
  e5Poly(ctx, [[8.6, -9.0], [13.6, -8.0], [10.4, -6.8], [7.8, -7.6]], m.oliveLit);
  // 防弹狭缝挡风窗
  e5Poly(ctx, [[7.4, -11.8], [9.4, -11.6], [10.0, -9.6], [7.6, -9.8]], m.gunDark, m.steelMid, 0.48);
  // 车门阵营条
  e5Poly(ctx, [[3.4, -8.2], [7.8, -8.4], [7.8, -6.4], [3.4, -6.2]], pal.lit);
  // 车头防撞保险杠与大灯
  e5Poly(ctx, [[13.4, -5.6], [15.0, -5.4], [15.0, -3.6], [13.4, -3.8]], m.gunDark, m.edge, 0.48);
  ctx.beginPath();
  ctx.arc(13.8, -6.6, 0.9, 0, Math.PI * 2);
  ctx.fillStyle = m.dozerLit;
  ctx.fill();
  headlight(ctx, opts, 13.8, -6.6);

  // 三枚重型越野轮胎（后双排承重轮 + 前转向轮）
  for (const [wx, wy, r] of [[-8.6, 1.4, 3.0], [-3.0, 0.7, 3.0], [9.6, -0.8, 3.1]] as const) {
    ctx.beginPath();
    ctx.arc(wx, wy, r, 0, Math.PI * 2);
    ctx.fillStyle = m.gunDark;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.72;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wx, wy, r * 0.52, 0, Math.PI * 2);
    ctx.fillStyle = m.oliveLit;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(wx, wy, r * 0.2, 0, Math.PI * 2);
    ctx.fillStyle = m.steelLit;
    ctx.fill();
    wheelMark(ctx, wx, wy, r, opts.march?.travel ?? opts.pose?.joints?.travel ?? 0);
  }

  ctx.restore();
}

/* =========================================================================
   9. 补给车队（mod_supply · 285 金 · 经济 · 移 3）：
   经典二战 2.5 吨六驱军用卡车——圆润军绿车头 + 高耸饱满「卡其圆拱帆布篷」
   + 篷侧粗阵营识别色带与亮黄补给徽章 + 车尾露出的木补给箱与油桶！
   ========================================================================= */
function paintModSupply(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra5ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  e5Shadow(ctx, 0.6, 2.2, 14.4, 4.8);

  // 底盘纵梁与三轴车轮底托
  e5Poly(ctx, [[-12.4, -1.6], [12.4, -4.4], [13.2, -1.0], [-11.8, 2.2]], m.gunDark, m.edge, 0.65);

  if (opts.idle) {
    ctx.save();
    settle(ctx, -4, -4, 0.022 * opts.idle.sway, 0.23 * opts.idle.breath);
  }
  // 标志性「高耸圆拱卡其军用帆布货篷（带篷骨肋条！）」（一秒区别于敞斗布雷车！）
  // 后货箱低木栏板
  e5Poly(ctx, [[-12.6, -2.0], [-12.6, -6.2], [2.8, -7.8], [2.8, -3.6]], m.oliveMid, m.edge, 0.65);
  // 饱满拱形帆布篷主体
  ctx.beginPath();
  ctx.moveTo(-12.6, -6.0);
  ctx.lineTo(-12.4, -13.6);
  ctx.quadraticCurveTo(-9.0, -17.8, -4.4, -17.2);
  ctx.lineTo(3.4, -17.8);
  ctx.quadraticCurveTo(5.6, -15.4, 3.2, -14.2);
  ctx.lineTo(2.8, -7.6);
  ctx.closePath();
  ctx.fillStyle = m.khakiMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.72;
  ctx.stroke();

  // 篷顶受光面与拱形支撑肋条
  ctx.beginPath();
  ctx.moveTo(-12.2, -13.4);
  ctx.quadraticCurveTo(-8.8, -17.4, -4.4, -16.9);
  ctx.lineTo(3.0, -17.4);
  ctx.lineTo(2.6, -13.0);
  ctx.lineTo(-12.2, -11.4);
  ctx.closePath();
  ctx.fillStyle = m.khakiLit;
  ctx.fill();

  for (const rx of [-8.8, -4.8, -0.8]) {
    e5Seg(ctx, rx, -16.8, rx - 0.2, -7.4, m.khakiShade, 0.78);
  }
  // 帆布篷侧面鲜明阵营色带 + 金黄后勤菱徽
  e5Poly(ctx, [[-12.2, -11.2], [2.6, -12.8], [2.6, -9.8], [-12.2, -8.2]], pal.mid);
  e5Poly(ctx, [[-12.0, -11.1], [-4.6, -11.9], [-4.6, -9.1], [-12.0, -8.3]], pal.lit);
  e5Poly(ctx, [[-5.6, -10.8], [-4.0, -12.0], [-2.4, -10.6], [-4.0, -9.4]], m.dozerLit, m.edge, 0.42);

  // 车尾掀开露出的木补给箱与黄铜油桶
  e5Poly(ctx, [[-14.4, -4.4], [-12.4, -4.6], [-12.4, -1.6], [-14.4, -1.4]], m.woodMid, m.edge, 0.5);
  e5Poly(ctx, [[-14.2, -7.6], [-12.4, -7.8], [-12.4, -4.8], [-14.2, -4.6]], m.dozerMid, m.edge, 0.48);
  if (opts.idle) ctx.restore();

  // 前部军绿驾驶室与圆润引擎罩
  e5Poly(ctx, [[3.0, -3.6], [3.0, -13.0], [9.0, -13.4], [10.4, -9.2], [14.2, -8.4], [14.6, -4.0], [3.0, -2.6]], m.oliveMid, m.edge, 0.7);
  e5Poly(ctx, [[3.2, -12.8], [8.8, -13.2], [7.2, -11.2], [3.2, -10.8]], m.oliveLit);
  e5Poly(ctx, [[9.0, -9.4], [14.0, -8.6], [10.6, -7.2], [8.2, -7.8]], m.oliveLit);
  // 驾驶室玻璃风挡
  e5Poly(ctx, [[7.6, -12.2], [9.6, -12.0], [10.2, -9.6], [7.6, -9.8]], m.steelLit, m.gunDark, 0.55);
  e5Poly(ctx, [[4.0, -8.6], [7.8, -8.8], [7.8, -6.8], [4.0, -6.6]], pal.mid);
  e5Poly(ctx, [[13.8, -5.6], [15.4, -5.4], [15.4, -3.8], [13.8, -4.0]], m.gunDark, m.edge, 0.45);
  ctx.beginPath();
  ctx.arc(14.2, -6.8, 0.95, 0, Math.PI * 2);
  ctx.fillStyle = m.dozerLit;
  ctx.fill();
  headlight(ctx, opts, 14.2, -6.8);

  // 六驱卡车三枚大轮
  for (const [wx, wy, r] of [[-9.2, 1.4, 3.0], [-3.6, 0.8, 3.0], [10.0, -0.8, 3.1]] as const) {
    ctx.beginPath();
    ctx.arc(wx, wy, r, 0, Math.PI * 2);
    ctx.fillStyle = m.gunDark;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.72;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wx, wy, r * 0.5, 0, Math.PI * 2);
    ctx.fillStyle = m.oliveLit;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(wx, wy, r * 0.2, 0, Math.PI * 2);
    ctx.fillStyle = m.steelLit;
    ctx.fill();
    wheelMark(ctx, wx, wy, r, opts.march?.travel ?? opts.pose?.joints?.travel ?? 0);
  }

  ctx.restore();
}

/* =========================================================================
   10. 战斗工兵（mod_pioneer · 265 金 · 建造者 · 移 2）：
   机械化前线突击工兵——M1 钢盔 + 鼓胀工兵爆破背囊 + 高举长柄工兵十字镐/重钳
   + 脚旁鲜明工程黄爆破工具箱与两袋卡其沙袋 + 钢工字梁（明显区别于本体推土机建筑队与步兵班！）
   ========================================================================= */
function paintModPioneer(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra5ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  e5Shadow(ctx, 1.0, 1.4, 9.6, 3.6);

  if (!opts.march) {
    // 脚旁后侧卡其防弹沙袋堆
    e5Poly(ctx, [[-8.6, 0.8], [-7.6, -0.8], [-3.2, -0.8], [-2.2, 0.8], [-3.2, 2.2], [-7.6, 2.2]], m.khakiMid, m.edge, 0.52);
    e5Poly(ctx, [[-8.2, 0.6], [-7.4, -0.6], [-3.6, -0.6], [-3.8, 0.6]], m.khakiLit);
    e5Poly(ctx, [[-7.6, -0.8], [-6.6, -2.2], [-2.8, -2.2], [-2.0, -0.8], [-2.8, 0.4], [-6.8, 0.4]], m.khakiMid, m.edge, 0.52);
  }

  // 突击战斗工兵主体（跨步稳立，肩扛/斜举重型工兵十字镐，背负炸药/钢缆包）
  ctx.save();
  ctx.translate(-0.6, 0.6);
  ctx.scale(1.06, 1.06);
  drawE5SoldierLegs(ctx, m, 0.92, false, opts.march?.front);
  reactRank(ctx, opts, false);
  breathe(ctx, opts.idle, false);

  // 背后鼓胀的卡其工程背囊与捆卷铁丝/导爆索
  e5Poly(ctx, [[-5.2, -14.6], [-2.2, -14.8], [-2.0, -9.4], [-5.0, -9.4]], m.khakiMid, m.edge, 0.55);
  e5Poly(ctx, [[-5.0, -14.4], [-2.4, -14.6], [-2.4, -12.6], [-5.0, -12.4]], m.khakiLit);
  // 背挂圆筒爆破管
  e5Seg(ctx, -4.4, -15.6, -2.0, -16.8, m.dozerMid, 1.6);

  // 军绿野战工兵夹克 + 醒目阵营胸肩甲块 + 宽弹药工程腰带
  e5Poly(ctx, [[-2.7, -9.8], [2.6, -9.8], [3.0, -6.4], [-2.8, -6.6]], m.oliveMid, m.edge, 0.56);
  e5Poly(ctx, [[-2.6, -15.2], [2.7, -15.0], [2.6, -9.6], [-2.6, -9.6]], m.oliveMid, m.edge, 0.64);
  e5Poly(ctx, [[-2.4, -15.0], [0.4, -14.9], [0.2, -9.8], [-2.4, -9.8]], m.oliveLit);
  e5Poly(ctx, [[-2.7, -15.2], [2.7, -15.0], [2.4, -12.4], [-2.5, -12.6]], pal.mid, m.edge, 0.46);
  e5Poly(ctx, [[-2.5, -15.1], [0.5, -15.0], [0.3, -12.6], [-2.4, -12.7]], pal.lit);
  e5Poly(ctx, [[-2.8, -10.4], [2.7, -10.2], [2.7, -9.2], [-2.8, -9.4]], m.khakiShade);

  drawE5Head(ctx, pal, m, 0.4, -17.8);

  const arm = opts.pose?.joints?.front;
  if (arm) settle(ctx, 1, -14.1, -0.8 * arm.load + (0.96 + arm.aim) * arm.strike);
  else if (opts.march) settle(ctx, 1, -14.1, 0.17 * Math.sin(opts.march.front.phase) * opts.march.front.weight);
  // 双手高举长柄钢制「战斗工兵十字镐」（强建造剪影！）
  e5Poly(ctx, [[-2.0, -14.0], [-0.4, -14.2], [3.0, -16.8], [2.0, -17.8]], m.oliveShade, m.edge, 0.45);
  e5Poly(ctx, [[1.4, -13.8], [2.8, -13.4], [5.8, -15.2], [4.6, -16.4]], m.oliveLit, m.edge, 0.48);
  // 镐木柄
  e5Seg(ctx, -2.6, -12.0, 7.6, -18.8, m.edge, 2.3);
  e5Seg(ctx, -2.6, -12.0, 7.6, -18.8, m.woodMid, 1.35);
  // 弧形亮钢双头十字镐铁刃
  ctx.beginPath();
  ctx.moveTo(4.2, -22.2);
  ctx.quadraticCurveTo(7.4, -19.2, 9.8, -15.4);
  ctx.lineTo(8.4, -14.8);
  ctx.quadraticCurveTo(6.4, -18.2, 3.2, -21.2);
  ctx.closePath();
  ctx.fillStyle = m.steelLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.62;
  ctx.stroke();
  ctx.restore();

  if (!opts.march) {
    // 右前脚旁「工程黄铁皮工具/爆破箱」+ 斜放短钢梁（瞬间传达建造者定位！）
    e5Poly(ctx, [[3.8, -2.0], [8.8, -2.8], [10.4, -1.2], [5.4, -0.4]], m.dozerLit, m.edge, 0.55);
    e5Poly(ctx, [[3.8, -2.0], [5.4, -0.4], [5.4, 2.4], [3.8, 0.8]], m.dozerMid, m.edge, 0.55);
    e5Poly(ctx, [[5.4, -0.4], [10.4, -1.2], [10.4, 1.6], [5.4, 2.4]], m.dozerShade, m.edge, 0.55);
    e5Poly(ctx, [[5.8, -1.2], [8.6, -1.6], [8.8, -0.6], [6.0, -0.2]], pal.mid);
    e5Seg(ctx, 4.6, 2.8, 11.4, 1.6, m.steelMid, 1.5);
  }

  ctx.restore();
}

/* =========================================================================
   11. 重机枪地堡（mod_mgbunker · 330 金 · 攻 32 · 甲 15 · 射程 4 · 建筑）：
   大西洋壁垒沉陷式低矮超宽混凝土重机枪地堡——阶梯式外挑防爆厚顶板 + 侧翼防弹挡墙
   + 宽扁圆弧装甲机枪穹盖与黑长射孔 + 伸出双联重机枪与金黄铜弹链（低趴宽广，明显区别于高耸八角本体碉堡！）
   ========================================================================= */
function paintModMgBunker(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra5ModMat(opts.dim);
  // 建筑锁定西北受光，不随朝向翻转
  e5Poly(ctx, [[-14.6, 2.0], [5.6, -4.4], [17.4, 1.6], [1.4, 7.2]], 'rgba(22, 23, 20, 0.38)');

  // 沉陷式防弹覆土坡与宽大卡其沙袋护基
  e5Poly(ctx, [[-15.2, 0.8], [-8.8, -4.6], [8.8, -4.6], [15.2, 0.8], [9.0, 5.4], [-9.0, 5.4]], m.khakiShade, m.edge, 0.65);

  // 左右外伸防弹翼墙（大西洋壁垒地堡独有的宽大倒八字防爆护翼！）
  e5Poly(ctx, [[-14.2, 0.2], [-12.6, -6.2], [-8.2, -4.4], [-9.2, 3.4]], m.concLit, m.edge, 0.68);
  e5Poly(ctx, [[9.2, 3.4], [8.2, -4.4], [12.6, -6.2], [14.2, 0.2]], m.concShade, m.edge, 0.68);

  // 低趴宽厚钢筋混凝土主堡体（比本体碉堡更矮更宽更沉实）
  e5Poly(ctx, [[-9.2, 3.8], [-8.6, -6.4], [8.6, -6.4], [9.2, 3.8]], m.concMid, m.edge, 0.74);
  e5Poly(ctx, [[-9.0, 3.6], [-8.4, -6.2], [-2.0, -6.2], [-2.4, 3.6]], m.concLit);

  // 阶梯状防跳弹宽黑射孔 + 探出的水冷/重型双联机枪管与黄铜弹链！
  e5Poly(ctx, [[-6.8, -3.8], [6.8, -3.8], [6.4, -0.6], [-6.4, -0.6]], '#14171a', m.concTop, 0.55);
  e5Seg(ctx, -2.4, -2.2, -2.8, 3.0, m.edge, 2.7);
  e5Seg(ctx, -2.4, -2.2, -2.8, 3.0, m.gunDark, 1.7);
  e5Seg(ctx, 2.4, -2.2, 3.4, 2.8, m.edge, 2.7);
  e5Seg(ctx, 2.4, -2.2, 3.4, 2.8, m.gunDark, 1.7);
  e5Seg(ctx, -0.4, -1.6, 1.2, -1.6, m.brassLit, 1.2);

  // 前立面底部阵营涂装识别宽条
  e5Poly(ctx, [[-8.6, 1.4], [8.6, 1.4], [8.8, 3.2], [-8.8, 3.2]], pal.mid);
  e5Poly(ctx, [[-8.6, 1.4], [0.0, 1.4], [0.0, 3.2], [-8.8, 3.2]], pal.lit);

  // 超厚外挑防航弹混凝土平顶板（双层叠檐！）
  e5Poly(ctx, [[-13.4, -6.4], [-8.2, -11.4], [8.2, -11.4], [13.4, -6.4], [9.0, -4.4], [-9.0, -4.4]], m.concTop, m.edge, 0.76);
  e5Poly(ctx, [[-13.4, -6.4], [-9.0, -4.4], [9.0, -4.4], [13.4, -6.4], [13.2, -4.8], [9.0, -2.8], [-9.0, -2.8], [-13.2, -4.8]], m.concShade, m.edge, 0.55);

  ctx.save();
  trainGun(ctx, opts);
    // 顶置低矮圆弧「托布鲁克铸钢机枪穹塔」+ 潜望镜 + 小阵营铁牌
    ctx.beginPath();
    ctx.ellipse(0.0, -9.2, 5.2, 2.6, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(5.2, -8.2);
    ctx.ellipse(0.0, -8.2, 5.2, 1.8, 0, 0, Math.PI);
    ctx.closePath();
    ctx.fillStyle = m.steelMid;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.65;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-1.4, -9.6, 2.6, 1.1, -0.1, 0, Math.PI * 2);
    ctx.fillStyle = m.steelLit;
    ctx.fill();
    // 穹顶机枪短管与阵营标识条
    e5Seg(ctx, 2.6, -9.2, 7.6, -10.8, m.gunDark, 1.5);
    e5Poly(ctx, [[-4.8, -8.6], [4.8, -8.6], [4.8, -7.4], [-4.8, -7.4]], pal.mid);
  ctx.restore();

  // 前缘压阵沙袋小弧
  for (const [sx, sy] of [[-11.2, 2.4], [11.2, 2.4], [-6.8, 4.4], [6.8, 4.4]] as const) {
    e5Poly(ctx, [[sx - 2.2, sy - 0.6], [sx + 2.2, sy - 0.6], [sx + 2.0, sy + 0.8], [sx - 2.0, sy + 0.8]], m.khakiMid, m.edge, 0.45);
  }
}

/* =========================================================================
   12. 混凝土掩体墙（mod_concretewall · 195 金 · 甲 18 · 建筑）：
   重型预制浇筑钢筋混凝土防弹墙——厚实斜坡胸墙体 + 三个加强混凝土扶壁肋墩
   + 顶部防弹探檐射孔 + 阵营涂装警戒斜纹 + 底部卡其沙袋（比 E4 胸墙更厚重现代！）
   ========================================================================= */
function paintModConcreteWall(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra5ModMat(opts.dim);
  e5Poly(ctx, [[-14.6, 2.0], [6.0, -3.4], [16.4, 2.0], [1.4, 6.2]], 'rgba(22, 23, 20, 0.36)');

  // 底部加固混凝土条形基座与前侧沙袋
  e5Poly(ctx, [[-14.2, 1.6], [-11.8, -2.2], [11.8, -2.2], [14.2, 1.6], [11.6, 4.4], [-11.6, 4.4]], m.concShade, m.edge, 0.66);

  // 厚重倾角钢筋混凝土主墙体（分段预制模缝 + 加强扶壁肋）
  e5Poly(ctx, [[-13.4, 1.6], [-12.2, -10.4], [12.2, -10.4], [13.4, 1.6]], m.concMid, m.edge, 0.74);
  e5Poly(ctx, [[-13.2, 1.4], [-12.0, -10.2], [-3.2, -10.2], [-3.8, 1.4]], m.concLit);
  // 预制混凝土竖向分缝与钢筋拉杆孔
  for (const jx of [-4.4, 4.4]) {
    e5Seg(ctx, jx, -10.2, jx * 1.06, 1.6, m.concShade, 0.85);
  }

  // 前立面三座突出重型混凝土扶壁肋墩（甲 18 厚重结构感！）
  for (const bx of [-9.4, 0.0, 9.4]) {
    e5Poly(ctx, [[bx - 1.4, 2.8], [bx - 1.2, -6.2], [bx + 1.2, -6.2], [bx + 1.4, 2.8]], m.concLit, m.edge, 0.58);
    e5Poly(ctx, [[bx + 0.1, 2.8], [bx + 0.1, -6.2], [bx + 1.2, -6.2], [bx + 1.4, 2.8]], m.concShade);
  }

  // 墙腰醒目阵营涂装带（避开扶壁或横贯整体）
  e5Poly(ctx, [[-12.6, -4.6], [12.6, -4.6], [12.8, -2.4], [-12.8, -2.4]], pal.mid);
  e5Poly(ctx, [[-12.6, -4.6], [-0.4, -4.6], [-0.4, -2.4], [-12.8, -2.4]], pal.lit);

  // 顶部厚实外挑防弹顶檐 + 三个深黑步枪射孔
  e5Poly(ctx, [[-13.4, -10.4], [-10.8, -13.6], [10.8, -13.6], [13.4, -10.4], [12.4, -8.8], [-12.4, -8.8]], m.concTop, m.edge, 0.74);
  e5Poly(ctx, [[-13.2, -10.4], [-12.4, -8.8], [12.4, -8.8], [13.2, -10.4]], m.concShade, m.edge, 0.5);
  for (const sx of [-7.0, 0.0, 7.0]) {
    e5Poly(ctx, [[sx - 2.0, -8.4], [sx + 2.0, -8.4], [sx + 1.8, -6.4], [sx - 1.8, -6.4]], '#16191c', m.concLit, 0.45);
  }
  if (opts.idle) {
    const x = 1.15 * opts.idle.sway;
    e5Seg(ctx, x - 0.56, -7.4, x + 0.56, -7.4, '#e8cc8b', 0.66);
  }

  // 墙前卡其沙袋与黄黑反光警戒块
  for (const [sx, sy] of [[-5.0, 3.2], [5.0, 3.2], [-11.8, 2.8], [11.8, 2.8]] as const) {
    e5Poly(ctx, [[sx - 2.2, sy - 0.7], [sx + 2.2, sy - 0.7], [sx + 2.0, sy + 0.8], [sx - 2.0, sy + 0.8]], m.khakiMid, m.edge, 0.48);
  }
  e5Poly(ctx, [[-1.6, 0.4], [1.6, 0.4], [1.6, 1.8], [-1.6, 1.8]], m.dozerMid, m.edge, 0.42);
}

/* =========================================================================
   13. 反坦克拒马（mod_dragonsteeth · 70 金 · 甲 10 · 建筑）：
   齐格菲防线经典组合——两排交错浇筑混凝土「龙牙」四棱锥体阵（暖灰混凝土同源材质）
   + 前方一座立体的「捷克刺猬」三向交叉重工字钢拒马 + 阵营警示小旗！
   ========================================================================= */
function paintModDragonsTeeth(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra5ModMat(opts.dim);
  e5Poly(ctx, [[-14.0, 2.0], [4.6, -4.0], [15.4, 1.8], [0.8, 6.2]], 'rgba(22, 23, 20, 0.34)');

  // 浇筑混凝土条形底座垫板
  e5Poly(ctx, [[-13.8, 1.4], [-4.8, -5.0], [13.8, 0.8], [4.8, 5.2]], m.concShade, m.edge, 0.62);
  e5Poly(ctx, [[-13.0, 1.2], [-4.6, -4.4], [13.0, 0.8], [4.6, 4.6]], m.concMid);

  // 辅助绘制单个标准「龙牙」混凝土四棱锥（西北受光面 + 东南阴影面 + 阵营底座标线）
  const drawTooth = (tx: number, ty: number, s: number) => {
    const w = 3.2 * s;
    const h = 7.4 * s;
    // 左受光斜面
    e5Poly(ctx, [[tx - w, ty + 0.6], [tx - 0.4 * s, ty - h], [tx + 0.4 * s, ty - h], [tx + 0.2 * s, ty + 1.8 * s]], m.concLit, m.edge, 0.58);
    // 右背光斜面
    e5Poly(ctx, [[tx + 0.2 * s, ty + 1.8 * s], [tx + 0.4 * s, ty - h], [tx + w, ty + 0.4], [tx + 0.2 * s, ty + 1.8 * s]], m.concShade, m.edge, 0.58);
    // 顶部截平小帽
    e5Poly(ctx, [[tx - 0.7 * s, ty - h], [tx + 0.7 * s, ty - h], [tx + 0.4 * s, ty - h + 0.9 * s], [tx - 0.4 * s, ty - h + 0.9 * s]], m.concTop);
  };

  // 后排 3 座较高混凝土龙牙
  drawTooth(-7.6, -1.6, 1.02);
  drawTooth(-1.4, -2.4, 1.12);
  drawTooth(4.8, -1.8, 1.04);

  // 阵营警示小三角旗（插于后排混凝土龙牙旁，1× 清晰分红蓝！）
  e5Seg(ctx, -10.4, 0.2, -10.4, -12.4, m.gunDark, 1.0);
  e5Poly(ctx, flutter(opts.idle, [[-10.2, -12.2], [-3.8, -10.8], [-10.2, -8.8]]), pal.mid, m.edge, 0.48);
  e5Poly(ctx, flutter(opts.idle, [[-10.2, -12.0], [-6.2, -11.1], [-10.2, -10.2]]), pal.lit);

  // 前排左侧 2 座矮龙牙 + 右前侧经典「捷克刺猬」三向交叉钢工字梁拒马！
  drawTooth(-5.4, 1.8, 0.92);
  drawTooth(0.6, 2.2, 0.96);

  // 标志性「捷克刺猬」三轴交叉工字钢反坦克拒马（黑铁+高光钢脊，与混凝土龙牙形成超强质感对比！）
  const hx = 7.4;
  const hy = 0.8;
  // 三根相互正交的粗重工字钢梁
  e5Seg(ctx, hx - 5.2, hy + 2.8, hx + 5.2, hy - 5.8, m.edge, 3.0);
  e5Seg(ctx, hx - 5.2, hy + 2.8, hx + 5.2, hy - 5.8, m.gunMid, 1.8);
  e5Seg(ctx, hx - 4.8, hy + 2.4, hx + 4.8, hy - 6.0, m.steelLit, 0.55);

  e5Seg(ctx, hx + 5.4, hy + 2.6, hx - 4.8, hy - 5.6, m.edge, 3.0);
  e5Seg(ctx, hx + 5.4, hy + 2.6, hx - 4.8, hy - 5.6, m.gunDark, 1.8);
  e5Seg(ctx, hx + 5.0, hy + 2.2, hx - 4.4, hy - 5.8, m.steelMid, 0.55);

  e5Seg(ctx, hx - 0.6, hy + 3.6, hx + 0.8, hy - 7.8, m.edge, 3.0);
  e5Seg(ctx, hx - 0.6, hy + 3.6, hx + 0.8, hy - 7.8, m.gunMid, 1.8);
  e5Seg(ctx, hx - 0.3, hy + 3.2, hx + 0.6, hy - 7.8, m.steelLit, 0.6);

  // 钢梁交汇中心铆接阵营色节点板
  e5Poly(ctx, [[hx - 1.5, hy - 2.6], [hx + 1.5, hy - 2.6], [hx + 1.5, hy - 0.4], [hx - 1.5, hy - 0.4]], pal.mid, m.edge, 0.45);
  e5Poly(ctx, [[hx - 1.3, hy - 2.4], [hx, hy - 2.4], [hx, hy - 0.6], [hx - 1.3, hy - 0.6]], pal.lit);
}

export const ERA5_MOD_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  mod_heavytank: { paint: paintModHeavyTank, ringRx: 14.8, ringRy: 6.2, barY: 6.8, hitTop: 26 },
  mod_destroyer: { paint: paintModDestroyer, waterUnit: true, barY: 6.8, hitTop: 26 },
  mod_spg: { paint: paintModSpg, ringRx: 13.8, ringRy: 5.8, barY: 6.4, hitTop: 28 },
  mod_flak: { paint: paintModFlak, ringRx: 13.2, ringRy: 5.6, barY: 6.2, hitTop: 30 },
  mod_atgun: { paint: paintModAtGun, ringRx: 12.6, ringRy: 5.2, barY: 5.8, hitTop: 20 },
  mod_heavy_mortar: { paint: paintModHeavyMortar, ringRx: 12.2, ringRy: 5.2, barY: 5.8, hitTop: 23 },
  mod_paratrooper: { paint: paintModParatrooper, ringRx: 10.6, ringRy: 4.5, barY: 5.4, hitTop: 34 },
  'minelayer-truck': { paint: paintMinelayerTruck, ringRx: 14.0, ringRy: 5.8, barY: 6.4, hitTop: 20 },
  mod_supply: { paint: paintModSupply, ringRx: 14.0, ringRy: 5.8, barY: 6.4, hitTop: 22 },
  mod_pioneer: { paint: paintModPioneer, ringRx: 10.8, ringRy: 4.6, barY: 5.4, hitTop: 24 },
  mod_mgbunker: { paint: paintModMgBunker, ringRx: 14.4, ringRy: 6.0, barY: 6.6, hitTop: 18 },
  mod_concretewall: { paint: paintModConcreteWall, ringRx: 14.2, ringRy: 5.8, barY: 6.2, hitTop: 18 },
  mod_dragonsteeth: { paint: paintModDragonsTeeth, ringRx: 13.8, ringRy: 5.6, barY: 6.0, hitTop: 16 },
};
