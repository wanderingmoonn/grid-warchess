/**
 * 时代 7（装甲时代 / `armor-era7`）全 9 个单位与建筑的斜俯视 3D 微缩沙盘绘制模块。
 *
 * 与 E7 装甲堡垒城市完全同源材质语言：
 * - 冷硬军绿六边形复合装甲（#b2c0b3 / #9aa89c / #748478 / #4a574f）+ 工业警示黄（#f1c75b / #dfa538）+
 *   暗钢重工骨架 + 战术青蓝光电；
 * - 3 台可装配素体（`armor_hawk` 隼 / `armor_anvil` 砧 / `armor_forge` 炉）接入
 *   `angled-units-armor-modules.ts` 动态挂件系统，随 `unit.modules` 与 `offlineModules` 实时变化外观；
 * - 同时覆盖 2 座建筑（装配坞、燃煤电站）、2 台经济单位（无人矿队、农产集团）、1 台建造单位（工程机组）与
 *   1 架召唤无人机（蜂群无人机）。
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import {
  type ArmorHardpoints,
  armorPoly,
  armorSeg,
  armorShadow,
  getArmorMat,
  paintArmorLayerPlates,
  paintArmorLayerSystemsAndDevices,
  paintArmorLayerUnder,
  paintArmorLayerWeapons,
  splitFrameModules,
} from './angled-units-armor-modules.ts';

/* =========================================================================
   1. 「隼」侦察型（armor_hawk · hover 悬浮空军 · 槽位 main:1 / sys:1 / dev:1）
   冷硬军绿双涵道高速悬浮侦察机：尖锐楔形机首 + 青蓝光电座舱 + 双侧涵道推进器 + 机身下挂主武器硬点
   ========================================================================= */
const HAWK_HP: ArmorHardpoints = {
  era: 'e7',
  chassis: 'hover',
  hull: { cx: 0.4, cy: -6.8, rx: 9.2, ry: 4.2 },
  under: { x: 0.0, y: -2.2 },
  frontBow: { x: 10.2, y: -5.4, scale: 0.72 },
  main: [{ x: 3.4, y: -4.2, scale: 0.78 }],
  sub: [],
  sysTop: { x: -1.8, y: -11.4, scale: 0.85 },
  sysBack: { x: -7.4, y: -7.4, scale: 0.82 },
  devices: [{ x: -3.2, y: -4.4, scale: 0.84 }],
};

function paintArmorHawk(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getArmorMat(opts.dim);
  const mods = splitFrameModules(opts);
  ctx.save();
  ctx.scale(opts.facing, 1);

  armorShadow(ctx, 0.4, 0.8, 10.4, 3.6, true);
  paintArmorLayerUnder(ctx, HAWK_HP, pal, opts, mods);

  // 远侧（后上）涵道悬浮引擎舱
  armorPoly(ctx, [[-4.8, -11.2], [2.4, -12.6], [4.2, -9.8], [-3.2, -8.4]], m.e7Shade, m.edge, 0.58);
  ctx.beginPath();
  ctx.ellipse(-0.4, -10.8, 2.2, 0.95, -0.18, 0, Math.PI * 2);
  ctx.fillStyle = m.gunDark;
  ctx.fill();

  // 双垂尾稳定翼
  armorPoly(ctx, [[-11.2, -9.0], [-13.0, -13.6], [-8.8, -12.4], [-6.8, -8.8]], m.e7Mid, m.edge, 0.58);
  armorPoly(ctx, [[-11.8, -11.8], [-9.4, -11.2], [-8.8, -9.8], [-11.0, -10.4]], pal.mid);

  // 流线尖锐楔形侦察机身主壳
  armorPoly(
    ctx,
    [
      [-10.2, -6.4], [-5.4, -10.6], [4.8, -10.2], [11.6, -6.2],
      [9.4, -4.0], [-7.2, -3.6],
    ],
    m.e7Mid,
    m.edge,
    0.68,
  );
  // 机身受光顶脊 + 阵营箭形涂装
  armorPoly(ctx, [[-8.8, -7.2], [-4.6, -10.4], [4.4, -10.0], [10.4, -6.4], [2.6, -6.6]], m.e7Top, m.edge, 0.52);
  armorPoly(ctx, [[-6.8, -7.4], [2.6, -7.8], [5.0, -6.4], [-5.2, -6.0]], pal.mid);
  armorPoly(ctx, [[-5.6, -7.3], [1.8, -7.6], [2.4, -6.7], [-4.8, -6.5]], pal.lit);

  // 全景蔚蓝/青光侦察光学座舱罩
  armorPoly(ctx, [[1.6, -9.6], [6.6, -9.0], [9.4, -6.4], [3.6, -6.8]], m.cyanGlow, m.edge, 0.52);
  armorSeg(ctx, 2.6, -8.8, 6.2, -8.4, '#ffffff', 0.8);

  // 近侧（前下）大型倾斜涵道悬浮推进器 + 下吹青蓝悬浮微光
  armorPoly(ctx, [[-5.2, -5.8], [2.6, -7.0], [4.4, -3.8], [-3.4, -2.6]], m.e7Lit, m.edge, 0.65);
  ctx.beginPath();
  ctx.ellipse(-0.4, -4.8, 2.6, 1.1, -0.16, 0, Math.PI * 2);
  ctx.fillStyle = m.gunDark;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-0.4, -2.1, 3.0, 1.0, -0.1, 0, Math.PI * 2);
  ctx.fillStyle = m.cyanSoft;
  ctx.fill();

  // 模块分层叠加：覆甲 → 武器 → 系统与设备
  paintArmorLayerPlates(ctx, HAWK_HP, pal, opts, mods);
  paintArmorLayerWeapons(ctx, HAWK_HP, pal, opts, mods);
  paintArmorLayerSystemsAndDevices(ctx, HAWK_HP, pal, opts, mods);

  ctx.restore();
}

/* =========================================================================
   2. 「砧」主战型（armor_anvil · tracked 重履带 · 槽位 main:1 / sub:1 / plate:2 / dev:1）
   低矮厚重军绿六边形装甲底盘 + 中央清晰模块化炮座圆环（裸素体露接口，装炮后变身重装主力）
   ========================================================================= */
const ANVIL_HP: ArmorHardpoints = {
  era: 'e7',
  chassis: 'tracked',
  hull: { cx: 0.4, cy: -5.4, rx: 10.6, ry: 4.4 },
  under: { x: 0.0, y: -0.6 },
  frontBow: { x: 11.4, y: -1.4, scale: 0.96 },
  main: [{ x: 0.6, y: -11.0, scale: 0.95 }],
  sub: [{ x: -4.8, y: -10.2, scale: 0.84 }],
  sysTop: { x: -2.0, y: -14.8, scale: 0.86 },
  sysBack: { x: -9.2, y: -7.4, scale: 0.86 },
  devices: [{ x: -7.6, y: -5.2, scale: 0.86 }],
};

function paintArmorAnvil(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getArmorMat(opts.dim);
  const mods = splitFrameModules(opts);
  const airborne = opts.airborne;
  ctx.save();
  ctx.scale(opts.facing, 1);

  armorShadow(ctx, 0.6, 1.6, 13.0, 4.6, airborne);
  paintArmorLayerUnder(ctx, ANVIL_HP, pal, opts, mods);

  // 基础厚重双履带底盘（若装了全地形履带 tracks，Under 层已画出更宽粗齿外履带形成明显升级）
  armorPoly(
    ctx,
    [[-11.8, -1.6], [10.4, -4.0], [12.0, -1.0], [10.4, 1.6], [-10.6, 3.6], [-12.4, 0.8]],
    m.gunDark,
    m.edge,
    0.72,
  );
  armorPoly(
    ctx,
    [[-10.8, -0.8], [9.8, -3.0], [10.8, -0.8], [9.6, 1.0], [-9.8, 2.8], [-11.2, 0.6]],
    m.gunMid,
  );
  // 5 枚承重轮
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const wx = -8.4 + t * 16.8;
    const wy = 1.4 - t * 2.2;
    ctx.beginPath();
    ctx.arc(wx, wy, 1.35, 0, Math.PI * 2);
    ctx.fillStyle = m.steelMid;
    ctx.fill();
  }

  // 厚重斜甲车体主壳（六边形复合装甲特征棱面）
  armorPoly(
    ctx,
    [
      [-11.6, -2.6], [-10.2, -8.2], [7.6, -9.6], [12.0, -5.8],
      [11.4, -2.6], [-10.2, -0.2],
    ],
    m.e7Mid,
    m.edge,
    0.72,
  );
  // 车顶平坦装甲甲板（NW 受光）
  armorPoly(ctx, [[-10.2, -8.2], [-4.8, -11.6], [8.8, -11.4], [7.6, -9.6]], m.e7Top, m.edge, 0.6);
  // 前倾斜复合首上装甲 + 阵营识别色带 + 双战术车灯
  armorPoly(ctx, [[7.6, -9.6], [11.8, -5.8], [10.2, -4.6], [6.4, -8.4]], m.e7Lit, m.edge, 0.55);
  armorPoly(ctx, [[-9.6, -5.4], [7.0, -6.8], [7.2, -4.8], [-9.4, -3.4]], pal.mid);
  armorPoly(ctx, [[-9.4, -5.3], [-1.0, -6.0], [-0.8, -4.4], [-9.2, -3.7]], pal.lit);
  ctx.fillStyle = m.amberLit;
  ctx.fillRect(10.0, -5.8, 1.4, 1.0);

  // 中央模块化重型炮座转盘基环（裸素体时极清晰地展示“空炮塔接口”）
  ctx.beginPath();
  ctx.ellipse(0.6, -9.8, 5.2, 2.4, -0.05, 0, Math.PI * 2);
  ctx.fillStyle = m.e7Shade;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.65;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0.6, -9.9, 3.6, 1.5, -0.05, 0, Math.PI * 2);
  ctx.fillStyle = m.gunDark;
  ctx.fill();

  // 模块分层叠加：覆甲（复合/反应/防爆裙板）→ 武器（主炮/副炮/破障铲）→ 系统与设备
  paintArmorLayerPlates(ctx, ANVIL_HP, pal, opts, mods);
  paintArmorLayerWeapons(ctx, ANVIL_HP, pal, opts, mods);
  paintArmorLayerSystemsAndDevices(ctx, ANVIL_HP, pal, opts, mods);

  ctx.restore();
}

/* =========================================================================
   3. 「炉」支援型（armor_forge · walker 双足步行机甲 · 槽位 sub:2 / sys:2 / dev:2）
   反关节双足重工支援机甲：宽大液压足部 + 厚实方箱躯干 + 发光单缝目镜 + 双宽肩武器/设备挂架
   ========================================================================= */
const FORGE_HP: ArmorHardpoints = {
  era: 'e7',
  chassis: 'walker',
  hull: { cx: 0.0, cy: -13.6, rx: 7.4, ry: 5.2 },
  under: { x: 0.0, y: -1.4 },
  frontBow: { x: 7.8, y: -10.8, scale: 0.78 },
  main: [],
  sub: [
    { x: 4.8, y: -16.0, scale: 0.84 },
    { x: -4.8, y: -17.4, scale: 0.78 },
  ],
  sysTop: { x: -0.2, y: -20.8, scale: 0.88 },
  sysBack: { x: -6.4, y: -14.2, scale: 0.88 },
  devices: [
    { x: 5.2, y: -11.4, scale: 0.84 },
    { x: -6.2, y: -11.6, scale: 0.8 },
  ],
};

function paintArmorForge(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getArmorMat(opts.dim);
  const mods = splitFrameModules(opts);
  const airborne = opts.airborne;
  ctx.save();
  ctx.scale(opts.facing, 1);

  armorShadow(ctx, 0.4, 1.4, 9.8, 3.6, airborne);
  paintArmorLayerUnder(ctx, FORGE_HP, pal, opts, mods);

  // 远侧机械反关节腿（左后腿）
  armorPoly(ctx, [[-4.8, -9.2], [-2.2, -9.2], [-4.8, -5.2], [-6.8, -5.4]], m.gunMid, m.edge, 0.55);
  armorPoly(ctx, [[-6.8, -5.4], [-4.8, -5.2], [-3.8, -0.6], [-6.2, -0.6]], m.e7Shade, m.edge, 0.58);
  armorPoly(ctx, [[-7.6, -1.0], [-2.8, -1.0], [-2.2, 0.6], [-8.0, 0.6]], m.gunDark, m.edge, 0.55);

  // 近侧机械反关节腿（右前主承重腿 + 警示黄膝盖护甲）
  armorPoly(ctx, [[0.8, -9.0], [3.8, -9.0], [2.4, -4.8], [-0.4, -5.0]], m.e7Mid, m.edge, 0.6);
  armorPoly(ctx, [[0.0, -5.8], [3.2, -5.8], [3.4, -4.0], [-0.2, -4.0]], m.amberMid, m.edge, 0.5);
  armorPoly(ctx, [[0.2, -4.4], [2.8, -4.4], [4.6, 0.4], [1.8, 0.6]], m.e7Lit, m.edge, 0.62);
  armorPoly(ctx, [[0.4, 0.0], [6.0, 0.0], [6.6, 1.8], [0.0, 1.8]], m.gunDark, m.edge, 0.58);

  // 腰部机械转盘核心
  armorPoly(ctx, [[-3.8, -10.6], [3.8, -10.8], [3.4, -8.4], [-3.4, -8.2]], m.gunDark, m.edge, 0.58);

  // 标志性「炉」厚重工业支援机甲躯干（宽肩斜角装甲箱 + 发光战术长条传感器眼）
  armorPoly(
    ctx,
    [[-6.4, -11.4], [-5.8, -19.2], [5.4, -19.6], [6.6, -13.0], [5.2, -10.4], [-5.4, -10.2]],
    m.e7Mid,
    m.edge,
    0.7,
  );
  // 受光肩顶与斜前装甲面
  armorPoly(ctx, [[-5.8, -19.2], [-2.0, -21.2], [6.4, -20.8], [5.4, -19.6]], m.e7Top, m.edge, 0.58);
  armorPoly(ctx, [[-5.6, -18.8], [0.4, -19.0], [0.8, -11.0], [-5.0, -10.8]], m.e7Lit);
  // 阵营色胸甲涂装带
  armorPoly(ctx, [[-5.8, -14.8], [5.8, -15.2], [5.6, -13.2], [-5.6, -12.8]], pal.mid);
  armorPoly(ctx, [[-5.6, -14.7], [0.6, -14.9], [0.6, -13.3], [-5.5, -13.1]], pal.lit);
  // 发光青蓝水平宽目镜（机甲头部传感舱）
  armorPoly(ctx, [[0.8, -18.0], [5.6, -17.8], [5.8, -16.1], [1.0, -16.3]], m.gunDark, m.edge, 0.45);
  armorPoly(ctx, [[1.4, -17.5], [5.2, -17.3], [5.3, -16.5], [1.5, -16.7]], m.cyanGlow);

  // 模块分层叠加：覆甲 → 双肩副武器 → 双系统 & 双设备
  paintArmorLayerPlates(ctx, FORGE_HP, pal, opts, mods);
  paintArmorLayerWeapons(ctx, FORGE_HP, pal, opts, mods);
  paintArmorLayerSystemsAndDevices(ctx, FORGE_HP, pal, opts, mods);

  ctx.restore();
}

/* =========================================================================
   4. 装配坞（armor_dock · 420 金 · 建筑）：
   直接呼应 E7 城池东北重型机甲装配龙门吊架 + 六边形装甲整备台 + 警示黄天车吊钩 + 阵营旗
   ========================================================================= */
function paintArmorDock(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getArmorMat(opts.dim);
  armorPoly(ctx, [[-13.4, 1.4], [2.4, -6.2], [15.4, 1.2], [0.8, 7.2]], 'rgba(18, 24, 22, 0.36)');

  // 厚重六边形军绿装甲整备基坪 + 警示黄停机标线
  armorPoly(ctx, [[-13.2, 0.0], [0.0, -6.6], [13.2, 0.0], [0.0, 6.2]], m.e7Shade, m.edge, 0.72);
  armorPoly(ctx, [[-12.2, 0.0], [0.0, -5.9], [12.2, 0.0], [0.0, 5.4]], m.e7Mid);
  // 中央暗钢装甲装配停机甲板 + 警示黄引导条
  armorPoly(ctx, [[-6.8, 0.0], [0.0, -3.4], [6.8, 0.0], [0.0, 3.4]], m.gunDark, m.amberMid, 0.75);
  armorSeg(ctx, -4.4, -0.4, 0.0, -2.5, m.amberLit, 0.85);
  armorSeg(ctx, 0.0, 2.5, 4.4, 0.4, m.amberLit, 0.85);

  // 左侧装配控制厢房 + 阵营色带
  armorPoly(ctx, [[-11.0, -0.8], [-11.0, -8.0], [-5.2, -5.2], [-5.2, 2.0]], m.e7Lit, m.edge, 0.65);
  armorPoly(ctx, [[-5.2, 2.0], [-5.2, -5.2], [-2.2, -6.8], [-2.2, 0.4]], m.e7Shade, m.edge, 0.65);
  armorPoly(ctx, [[-11.0, -8.0], [-8.0, -9.6], [-2.2, -6.8], [-5.2, -5.2]], m.e7Top, m.edge, 0.58);
  armorPoly(ctx, [[-10.6, -5.6], [-5.4, -3.2], [-5.4, -1.8], [-10.6, -4.2]], pal.mid);
  armorPoly(ctx, [[-9.6, -7.0], [-6.4, -5.5], [-6.4, -4.2], [-9.6, -5.7]], m.cyanGlow);

  // 标志性「横跨整备坪的重型钢铁龙门吊架 + 警示黄行车吊钩」（1× 一眼认出装配坞！）
  // 后柱 & 前柱
  armorPoly(ctx, [[-4.0, -3.6], [-4.0, -19.2], [-1.4, -19.2], [-1.4, -3.6]], m.e7Mid, m.edge, 0.62);
  armorPoly(ctx, [[6.4, 1.4], [6.4, -14.2], [9.0, -14.2], [9.0, 1.4]], m.e7Lit, m.edge, 0.62);
  // 龙门跨顶主钢梁（斜跨左右）
  armorPoly(ctx, [[-4.8, -19.4], [-1.0, -20.6], [10.0, -15.0], [6.0, -13.8]], m.e7Top, m.edge, 0.68);
  armorPoly(ctx, [[-4.8, -19.4], [6.0, -13.8], [6.0, -11.4], [-4.8, -17.0]], m.e7Shade, m.edge, 0.62);
  // 龙门梁上醒目警示黄天车小车 + 垂吊钢索与机械抓钩
  armorPoly(ctx, [[0.6, -16.8], [4.2, -15.0], [4.2, -12.6], [0.6, -14.4]], m.amberLit, m.edge, 0.58);
  armorSeg(ctx, 2.4, -12.8, 2.4, -5.6, m.steelLit, 0.9);
  armorPoly(ctx, [[0.8, -5.8], [4.0, -5.8], [3.2, -4.0], [1.6, -4.0]], m.amberMid, m.edge, 0.5);
  // 顶角阵营小旗
  armorSeg(ctx, -3.2, -20.0, -3.2, -25.2, m.steelLit, 0.9);
  armorPoly(ctx, [[-3.0, -25.0], [2.4, -23.8], [1.6, -21.6], [-3.0, -22.2]], pal.mid, m.edge, 0.45);
}

/* =========================================================================
   5. 燃煤电站（armor_coal · 620 金 · +120 供电 · 建筑）：
   军工重载火力发电站：双双曲线冷却塔 + 涡轮发电机厂房 + 高压变电塔（发光电弧绝缘子）
   ========================================================================= */
function paintArmorCoal(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getArmorMat(opts.dim);
  armorPoly(ctx, [[-13.4, 1.4], [2.4, -6.2], [15.4, 1.2], [0.8, 7.2]], 'rgba(18, 24, 22, 0.36)');

  // 工业混凝土基座
  armorPoly(ctx, [[-13.0, 0.0], [0.0, -6.4], [13.0, 0.0], [0.0, 6.0]], m.e7Shade, m.edge, 0.72);
  armorPoly(ctx, [[-12.0, 0.0], [0.0, -5.8], [12.0, 0.0], [0.0, 5.2]], m.gunMid);

  // 后排双标志性双曲线工业冷却塔 + 轻柔白蒸汽（1× 秒认发电站！）
  for (const [tx, ty, sc] of [[-5.6, -4.2, 0.92], [1.6, -6.8, 1.0]] as const) {
    ctx.save();
    ctx.translate(tx, ty);
    ctx.scale(sc, sc);
    // 蒸汽淡云
    ctx.fillStyle = opts.dim ? 'rgba(185, 190, 188, 0.35)' : 'rgba(232, 240, 242, 0.62)';
    ctx.beginPath();
    ctx.arc(0.8, -16.8, 2.5, 0, Math.PI * 2);
    ctx.arc(3.0, -18.8, 2.1, 0, Math.PI * 2);
    ctx.fill();
    // 冷却塔收腰塔身
    armorPoly(
      ctx,
      [[-4.4, 0.0], [-3.1, -8.4], [-3.4, -14.2], [3.4, -14.2], [3.1, -8.4], [4.4, 0.0]],
      m.e7Lit,
      m.edge,
      0.66,
    );
    armorPoly(ctx, [[0.0, 0.0], [0.0, -14.2], [3.4, -14.2], [3.1, -8.4], [4.4, 0.0]], m.e7Shade);
    // 冷却塔醒目阵营腰带与黑洞口
    armorPoly(ctx, [[-3.3, -10.8], [3.3, -10.8], [3.2, -9.0], [-3.2, -9.0]], pal.mid);
    ctx.beginPath();
    ctx.ellipse(0, -14.2, 3.4, 1.15, 0, 0, Math.PI * 2);
    ctx.fillStyle = m.gunDark;
    ctx.fill();
    ctx.restore();
  }

  // 前右重型涡轮发电机大厅（燃烧炉橙红散热格栅 + 高压供电绝缘子）
  armorPoly(ctx, [[-5.6, 2.2], [-5.6, -4.4], [3.2, -0.2], [3.2, 6.0]], m.e7Mid, m.edge, 0.66);
  armorPoly(ctx, [[3.2, 6.0], [3.2, -0.2], [9.8, -3.4], [9.8, 2.6]], m.e7Shade, m.edge, 0.66);
  armorPoly(ctx, [[-5.6, -4.4], [1.0, -7.6], [9.8, -3.4], [3.2, -0.2]], m.e7Top, m.edge, 0.6);
  // 炉膛散热橙光格栅
  for (const dx of [-4.2, -1.8, 0.6]) {
    armorPoly(ctx, [[dx, -2.0 + dx * 0.4], [dx + 1.4, -1.3 + dx * 0.4], [dx + 1.4, 1.0 + dx * 0.4], [dx, 0.3 + dx * 0.4]], m.amberLit);
  }
  // 右侧高压输电铁塔 + 亮青高压电弧节点（代表 +120 供电！）
  armorSeg(ctx, 8.6, -2.0, 9.6, -15.6, m.steelMid, 1.15);
  armorSeg(ctx, 11.4, -0.6, 9.6, -15.6, m.steelMid, 1.15);
  armorSeg(ctx, 6.8, -12.4, 12.6, -12.4, m.steelLit, 1.0);
  armorSeg(ctx, 7.6, -9.2, 11.8, -9.2, m.steelLit, 0.9);
  for (const ix of [7.2, 12.2]) {
    ctx.beginPath();
    ctx.arc(ix, -12.4, 1.0, 0, Math.PI * 2);
    ctx.fillStyle = m.cyanGlow;
    ctx.fill();
  }
}

/* =========================================================================
   6. 无人矿队（armor_minecrew · 400 金 · 经济）：
   全自动军工履带深掘钻矿车（硕大前伸圆锥钢螺旋钻头 + 满载矿石斗 + 无人激光雷达顶罩）
   ========================================================================= */
function paintArmorMinecrew(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getArmorMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  armorShadow(ctx, 0.4, 1.4, 12.4, 4.2);

  // 粗重矿用双履带
  armorPoly(ctx, [[-11.2, -0.6], [6.4, -2.8], [7.8, 0.0], [6.4, 2.2], [-10.0, 3.8], [-11.8, 1.2]], m.gunDark, m.edge, 0.68);
  armorPoly(ctx, [[-10.2, 0.0], [5.8, -2.0], [6.6, 0.0], [5.6, 1.4], [-9.2, 2.8], [-10.6, 1.0]], m.gunMid);

  // 后部满载深褐/金闪矿石的自卸矿斗
  armorPoly(ctx, [[-11.4, -2.0], [-11.8, -8.8], [-0.8, -9.4], [-0.4, -2.6]], m.e7Mid, m.edge, 0.65);
  armorPoly(ctx, [[-11.0, -8.6], [-7.2, -12.2], [-2.8, -11.4], [-0.8, -9.2]], m.amberShade, m.edge, 0.55);
  armorPoly(ctx, [[-8.8, -9.8], [-6.6, -11.6], [-4.4, -10.2]], m.amberLit);
  armorPoly(ctx, [[-11.0, -5.8], [-0.8, -6.4], [-0.8, -4.4], [-11.0, -3.8]], pal.mid);

  // 中部无人自动化控制舱（警示黄装甲顶 + 青光无人激光扫描眼）
  armorPoly(ctx, [[-0.6, -2.6], [-0.4, -10.8], [6.4, -10.2], [6.8, -3.2]], m.amberMid, m.edge, 0.65);
  armorPoly(ctx, [[-0.4, -10.8], [2.4, -12.4], [7.2, -11.6], [6.4, -10.2]], m.amberLit, m.edge, 0.55);
  armorPoly(ctx, [[3.6, -9.0], [6.2, -8.8], [6.4, -7.2], [3.8, -7.4]], m.cyanGlow, m.edge, 0.45);

  // 标志性「前伸重型旋转圆锥螺旋钻头」（1× 一眼认出采矿钻车！）
  armorPoly(ctx, [[6.4, -8.6], [15.4, -5.0], [6.6, -2.2]], m.steelLit, m.edge, 0.68);
  armorPoly(ctx, [[6.5, -5.2], [15.4, -5.0], [6.6, -2.2]], m.steelMid);
  // 螺旋钻纹线
  armorSeg(ctx, 8.2, -7.8, 8.4, -2.8, m.gunDark, 0.9);
  armorSeg(ctx, 10.6, -6.9, 10.8, -3.6, m.gunDark, 0.85);
  armorSeg(ctx, 12.8, -6.0, 12.9, -4.3, m.gunDark, 0.8);

  // 伴随悬停的小型勘探浮球无人机
  armorPoly(ctx, [[-6.4, -16.8], [-3.2, -17.4], [-2.8, -15.2], [-6.0, -14.6]], m.e7Top, m.edge, 0.5);
  ctx.beginPath();
  ctx.arc(-3.2, -16.0, 0.8, 0, Math.PI * 2);
  ctx.fillStyle = m.cyanGlow;
  ctx.fill();

  ctx.restore();
}

/* =========================================================================
   7. 农产集团（armor_agri · 380 金 · 经济）：
   大型全自动军工生态农产车：重型六轮底盘 + 半透明拱形恒温绿植温室胶囊 + 前置收获机械臂
   ========================================================================= */
function paintArmorAgri(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getArmorMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  armorShadow(ctx, 0.2, 1.4, 12.6, 4.2);

  // 重型全地形底盘托板 + 三枚宽胎
  armorPoly(ctx, [[-12.0, -1.2], [10.4, -3.6], [11.6, -0.4], [-10.8, 2.2]], m.e7Shade, m.edge, 0.66);
  armorPoly(ctx, [[-11.6, -2.4], [10.2, -4.6], [10.4, -3.2], [-11.4, -1.0]], pal.mid);
  for (const [wx, wy] of [[-8.6, 1.4], [-1.8, 0.6], [7.8, -0.6]] as const) {
    ctx.beginPath();
    ctx.arc(wx, wy, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = m.gunDark;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.58;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wx, wy, 1.0, 0, Math.PI * 2);
    ctx.fillStyle = m.amberMid;
    ctx.fill();
  }

  // 标志性「拱形玻璃温室生态培育胶囊」（内含鲜亮绿植垄，1× 一眼区分矿队与农产！）
  armorPoly(
    ctx,
    [[-11.0, -3.0], [-10.4, -10.8], [-5.2, -13.6], [2.4, -13.8], [5.8, -11.2], [5.6, -4.4]],
    opts.dim ? '#8aa395' : '#85c8e0',
    m.edge,
    0.66,
  );
  // 温室内部三道青翠水培作物绿垄
  armorPoly(ctx, [[-9.6, -4.4], [-9.2, -8.4], [4.4, -9.2], [4.4, -5.6]], opts.dim ? '#6f8769' : '#5ea853');
  armorPoly(ctx, [[-8.8, -6.2], [-8.4, -9.8], [3.6, -10.6], [3.6, -7.2]], opts.dim ? '#839c7c' : '#84cc66');
  // 温室银白拱形骨架肋条
  for (const rx of [-7.4, -3.2, 1.2]) {
    armorSeg(ctx, rx, -3.6, rx + 0.4, -13.4, m.steelLit, 0.9);
  }

  // 前置自动收割驾驶控制舱 + 展开收割宽梳臂
  armorPoly(ctx, [[5.4, -4.4], [5.6, -10.4], [10.4, -9.6], [11.4, -5.4], [11.2, -3.4]], m.amberMid, m.edge, 0.62);
  armorPoly(ctx, [[7.4, -9.4], [10.2, -9.0], [10.8, -6.4], [7.4, -6.6]], m.cyanGlow, m.edge, 0.45);
  // 前方宽幅自动收割滚筒
  armorPoly(ctx, [[10.8, -3.4], [13.8, -2.6], [13.2, 0.4], [10.2, -0.4]], m.amberLit, m.edge, 0.55);
  armorSeg(ctx, 11.8, -3.0, 11.2, 0.0, m.gunDark, 0.7);
  armorSeg(ctx, 13.0, -2.7, 12.4, 0.2, m.gunDark, 0.7);

  ctx.restore();
}

/* =========================================================================
   8. 工程机组（armor_engineer · 400 金 · 建造者）：
   时代 7 重型四足/履带双臂自主工程机甲（警示黄+军绿装甲舱 + 左高举吊臂 + 右电弧焊机械臂）
   ========================================================================= */
function paintArmorEngineer(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getArmorMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  armorShadow(ctx, 0.4, 1.4, 11.4, 4.0);

  // 稳固四向重型机械工程底盘（带四只液压撑脚与重履带）
  armorPoly(ctx, [[-9.6, -0.8], [7.6, -2.8], [9.2, 0.2], [7.6, 2.4], [-8.6, 3.8], [-10.4, 1.2]], m.gunDark, m.edge, 0.68);
  armorPoly(ctx, [[-8.8, -0.2], [7.0, -2.0], [8.0, 0.2], [6.8, 1.6], [-7.8, 2.8], [-9.2, 1.0]], m.gunMid);
  // 液压外伸稳定撑脚（工程机组特征！）
  armorSeg(ctx, -9.2, 1.8, -11.6, 3.6, m.amberMid, 1.8);
  armorSeg(ctx, 7.6, 1.2, 10.6, 2.6, m.amberMid, 1.8);

  // 旋转军绿+警示黄工程装甲主机身
  armorPoly(ctx, [[-7.6, -2.0], [-7.2, -10.8], [5.8, -11.4], [6.6, -3.0]], m.e7Mid, m.edge, 0.68);
  armorPoly(ctx, [[-7.2, -10.8], [-2.4, -12.8], [6.8, -12.4], [5.8, -11.4]], m.amberLit, m.edge, 0.58);
  armorPoly(ctx, [[-7.2, -6.2], [6.0, -6.8], [6.2, -4.8], [-7.0, -4.2]], pal.mid);
  // 全景蓝光工程操控窗 + 顶置橙色工程旋转警示灯
  armorPoly(ctx, [[0.8, -10.6], [5.6, -10.8], [6.0, -7.2], [1.0, -7.0]], m.cyanGlow, m.edge, 0.5);
  ctx.beginPath();
  ctx.arc(-1.8, -13.4, 1.25, 0, Math.PI * 2);
  ctx.fillStyle = m.amberLit;
  ctx.fill();

  // 左/后高举重型桁架工业吊装臂（黑黄斜纹）
  armorSeg(ctx, -3.6, -10.4, -1.2, -21.8, m.edge, 3.4);
  armorSeg(ctx, -3.6, -10.4, -1.2, -21.8, m.amberMid, 2.1);
  armorSeg(ctx, -1.2, -21.8, 9.6, -19.2, m.edge, 3.0);
  armorSeg(ctx, -1.2, -21.8, 9.6, -19.2, m.amberLit, 1.8);
  armorSeg(ctx, 9.2, -18.8, 9.2, -12.4, m.steelLit, 0.9);
  armorPoly(ctx, [[7.6, -12.6], [10.8, -12.6], [10.0, -10.6], [8.4, -10.6]], m.gunDark, m.edge, 0.48);

  // 前伸精密等离子电弧焊接机械臂 + 亮青焊光点
  armorSeg(ctx, 4.8, -5.8, 10.6, -7.2, m.edge, 2.4);
  armorSeg(ctx, 4.8, -5.8, 10.6, -7.2, m.steelLit, 1.3);
  armorSeg(ctx, 10.6, -7.2, 13.6, -4.2, m.edge, 2.1);
  armorSeg(ctx, 10.6, -7.2, 13.6, -4.2, m.amberLit, 1.15);
  ctx.beginPath();
  ctx.arc(14.0, -3.8, 1.6, 0, Math.PI * 2);
  ctx.fillStyle = m.cyanSoft;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(14.0, -3.8, 0.85, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  ctx.restore();
}

/* =========================================================================
   9. 蜂群无人机（armor_drone · 60 金 · 召唤空军）：
   轻巧灵活的军工四旋翼/涵道武装小无人机编组（明显小于「隼」素体，一眼看出是轻型召唤蜂群）
   ========================================================================= */
function paintArmorDrone(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getArmorMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  armorShadow(ctx, 0.0, 0.6, 7.6, 2.5, true);

  // 画出 2 架一前一后紧贴编队的迷你武装四旋翼蜂群机（凸显「蜂群」定位且绝不与「隼」混淆！）
  const drawMiniQuad = (ox: number, oy: number, sc: number): void => {
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(sc, sc);
    // X 型机臂
    armorSeg(ctx, -5.8, -2.4, 5.8, 1.6, m.gunDark, 1.25);
    armorSeg(ctx, -5.2, 1.8, 5.2, -2.6, m.gunDark, 1.25);
    // 四枚高速半透明旋翼盘
    for (const [rx, ry] of [[-5.8, -2.4], [5.8, 1.6], [-5.2, 1.8], [5.2, -2.6]] as const) {
      ctx.beginPath();
      ctx.ellipse(rx, ry, 2.6, 1.0, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(220, 236, 242, 0.35)';
      ctx.fill();
      ctx.strokeStyle = m.steelLit;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    // 核心军绿+阵营机身 + 青光机头探测眼 + 机腹微型机炮
    armorPoly(ctx, [[-3.4, -1.6], [2.6, -2.2], [4.2, -0.2], [2.2, 1.4], [-3.2, 1.2]], m.e7Mid, m.edge, 0.55);
    armorPoly(ctx, [[-2.6, -1.2], [2.2, -1.6], [2.6, -0.3], [-2.4, 0.0]], pal.lit);
    ctx.beginPath();
    ctx.arc(3.4, -0.4, 0.85, 0, Math.PI * 2);
    ctx.fillStyle = m.cyanGlow;
    ctx.fill();
    armorSeg(ctx, 1.4, 1.2, 5.4, 2.0, m.gunDark, 1.0);
    ctx.restore();
  };

  drawMiniQuad(-4.0, -9.2, 0.74);
  drawMiniQuad(2.8, -4.6, 0.92);

  ctx.restore();
}

export const ERA7_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  armor_hawk: { paint: paintArmorHawk, ringRx: 12.2, ringRy: 5.2, barY: 5.4, hitTop: 24 },
  armor_anvil: { paint: paintArmorAnvil, ringRx: 13.8, ringRy: 5.8, barY: 6.4, hitTop: 24 },
  armor_forge: { paint: paintArmorForge, ringRx: 12.2, ringRy: 5.2, barY: 6.0, hitTop: 28 },
  armor_dock: { paint: paintArmorDock, ringRx: 13.4, ringRy: 5.9, barY: 6.6, hitTop: 28 },
  armor_coal: { paint: paintArmorCoal, ringRx: 13.4, ringRy: 5.9, barY: 6.6, hitTop: 28 },
  armor_minecrew: { paint: paintArmorMinecrew, ringRx: 13.4, ringRy: 5.6, barY: 6.2, hitTop: 22 },
  armor_agri: { paint: paintArmorAgri, ringRx: 13.4, ringRy: 5.6, barY: 6.2, hitTop: 22 },
  armor_engineer: { paint: paintArmorEngineer, ringRx: 13.0, ringRy: 5.6, barY: 6.2, hitTop: 26 },
  armor_drone: { paint: paintArmorDrone, ringRx: 10.6, ringRy: 4.6, barY: 5.2, hitTop: 20 },
};
