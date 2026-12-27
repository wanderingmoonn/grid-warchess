/**
 * 时代 7（装甲时代）与时代 8（聚变时代）全部 6 台机甲裸素体（SDEX 高达比例 · 约 2.6~2.8 头身 · 微侧 3/4 英雄站姿）。
 *
 * 造型参考：万代 SDEX（SD EX-STANDARD）英雄比例 +《环太平洋》重工分甲 +《装甲核心》四足/高机动机甲 + 主流国模外甲/内构分件语言：
 * - 宽而锐利的 SDEX 机甲头雕（约占总高 32%，宽护颊 + 清晰面罩下巴 + 发光双目/全景战术目镜 + 标志性天线/王牌 V 角）；
 * - 微侧 3/4 英雄外八站姿：近侧肩腿立体前探、远侧肩腿微收出透视纵深，绝不僵硬立正；
 * - 宽肩收腰 + 分块前/侧裙甲 + 喇叭外扩式高达小腿甲与分体楔形大脚掌；
 * - 精雕 `0.48–0.56px` 模型级暗钢刻线，3× 特写依旧锐利无粗卡通黑边；
 * - 时代 7（隼 / 砧 / 炉）：冷硬军绿复合外甲 + 工业警示黄 + 深钛灰内构骨架（与 E7 装甲堡垒同源）；
 * - 时代 8（塔 2×2 四足 / 蜂群母体 / 猎手）：珠光瓷白锐利流线外甲 + 青蓝聚变光脉 + 磁约束浮游感（与 E8 聚变圣城同源）。
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import { armorPoly, armorSeg, armorShadow, getArmorMat, type ArmorMat } from './angled-units-armor-modules.ts';

interface MechaColors {
  top: string;
  lit: string;
  mid: string;
  shade: string;
  accent: string;
  accentLit: string;
  visor: string;
  glow: string;
  glowSoft: string;
  frameDark: string;
  frameMid: string;
  steel: string;
  edge: string;
}

function getMechaColors(era: 'e7' | 'e8', m: ArmorMat, dim: boolean): MechaColors {
  if (era === 'e7') {
    return {
      top: m.e7Top,
      lit: m.e7Lit,
      mid: m.e7Mid,
      shade: m.e7Shade,
      accent: m.amberMid,
      accentLit: m.amberLit,
      visor: m.cyanGlow,
      glow: m.cyanGlow,
      glowSoft: m.cyanSoft,
      frameDark: m.gunDark,
      frameMid: m.gunMid,
      steel: m.steelLit,
      edge: dim ? 'rgba(34, 38, 36, 0.52)' : 'rgba(24, 30, 28, 0.68)',
    };
  }
  return {
    top: m.e8Top,
    lit: m.e8Lit,
    mid: m.e8Mid,
    shade: m.e8Shade,
    accent: dim ? '#8da3b0' : '#4cc6e8',
    accentLit: m.cyanGlow,
    visor: m.cyanGlow,
    glow: m.cyanGlow,
    glowSoft: m.cyanSoft,
    frameDark: dim ? '#3a4248' : '#2a3744',
    frameMid: dim ? '#58646e' : '#4f6475',
    steel: m.steelLit,
    edge: dim ? 'rgba(42, 50, 58, 0.52)' : 'rgba(28, 42, 56, 0.68)',
  };
}

/** 精致裸素体硬点锁槽（提示后续武器/外甲挂载位） */
function drawHardpointNotch(ctx: CanvasRenderingContext2D, x: number, y: number, c: MechaColors): void {
  armorPoly(ctx, [[x - 1.4, y - 0.8], [x + 1.4, y - 1.0], [x + 1.4, y + 0.8], [x - 1.4, y + 1.0]], c.frameDark, c.edge, 0.35);
  ctx.fillStyle = c.accentLit;
  ctx.fillRect(x - 0.45, y - 0.4, 0.9, 0.8);
}

/* =========================================================================
   一、时代 7 · 「隼」侦察型（armor_hawk · hover 空中高速侦察机甲 · SDEX 3/4 战姿）
   参考：强袭自由 / 风灵 / 翼装侦察高达 SDEX
   特征：宽锐鹰首头雕 + 发光青蓝双目 + 双层展开高机动飞翼背包 + 3/4 空中巡航微错双腿 + 外扩高机动腿甲
   ========================================================================= */
function paintMechaHawk(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getArmorMat(opts.dim);
  const c = getMechaColors('e7', m, opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  armorShadow(ctx, 0.2, 2.2, 10.6, 3.4, true);

  ctx.save();
  ctx.translate(0, -1.8);

  // 1. 背部双层高机动空战翼（远侧右翼 + 近侧左主翼 + 双推进喷口青蓝离子尾焰）
  armorPoly(ctx, [[2.6, -16.2], [12.4, -24.4], [14.2, -21.2], [7.8, -13.6], [3.0, -13.8]], c.shade, c.edge, 0.5);
  armorPoly(ctx, [[4.6, -16.8], [11.6, -23.0], [12.4, -21.2], [6.4, -15.4]], pal.shade);
  // 近侧大主翼（双段折翼轮廓，锐利航空感）
  armorPoly(ctx, [[-2.4, -17.2], [-15.2, -24.2], [-16.0, -20.6], [-8.6, -13.4], [-3.0, -14.0]], c.mid, c.edge, 0.54);
  armorPoly(ctx, [[-3.6, -17.4], [-14.4, -23.4], [-13.2, -20.2], [-5.2, -15.6]], c.top);
  armorPoly(ctx, [[-5.6, -18.2], [-13.4, -21.8], [-12.6, -20.0], [-5.4, -16.8]], pal.lit);
  armorPoly(ctx, [[-8.6, -13.4], [-13.6, -16.0], [-11.8, -12.6], [-6.8, -11.4]], c.shade, c.edge, 0.48);
  // 背包悬浮主喷口
  armorPoly(ctx, [[-5.8, -12.8], [-2.8, -13.4], [-3.2, -10.8], [-6.0, -10.8]], c.frameDark, c.edge, 0.42);
  armorPoly(ctx, [[-5.6, -10.8], [-3.4, -10.8], [-4.5, -7.2]], c.glowSoft);

  // 2. 远侧右腿（外八微后撤巡航姿态，厚实外扩小腿 + 锐利脚掌）
  armorPoly(ctx, [[1.6, -10.8], [4.6, -10.6], [5.8, -6.8], [2.6, -7.0]], c.frameMid, c.edge, 0.46);
  armorPoly(ctx, [[2.2, -7.8], [6.2, -7.6], [7.6, -1.8], [2.8, -2.0]], c.shade, c.edge, 0.52);
  armorPoly(ctx, [[3.8, -8.4], [6.8, -7.2], [5.6, -5.0], [3.4, -6.0]], c.accent, c.edge, 0.42);
  armorPoly(ctx, [[2.6, -2.2], [7.8, -1.8], [9.6, 0.4], [3.8, 0.6]], c.frameDark, c.edge, 0.5);
  armorPoly(ctx, [[4.4, -1.8], [7.4, -1.6], [8.6, 0.0], [4.8, 0.1]], pal.shade);

  // 3. 近侧左腿（3/4 英雄外八前踏，喇叭形外扩高达小腿甲 + 大号楔形机甲战靴！）
  armorPoly(ctx, [[-5.2, -10.8], [-1.4, -10.8], [-2.4, -6.8], [-5.8, -7.0]], c.lit, c.edge, 0.5);
  armorPoly(ctx, [[-5.6, -7.2], [-2.0, -7.0], [-2.2, -5.6], [-5.4, -5.8]], c.frameDark);
  // 外扩阶梯高达小腿外甲（告别细腿！）
  armorPoly(ctx, [[-7.2, -6.4], [-1.6, -6.8], [-1.2, -1.2], [-7.4, -0.6]], c.mid, c.edge, 0.54);
  armorPoly(ctx, [[-6.8, -6.2], [-3.8, -6.4], [-3.6, -1.2], [-6.8, -0.8]], c.top);
  armorPoly(ctx, [[-4.8, -8.2], [-0.8, -7.0], [-1.8, -4.6], [-5.0, -5.4]], pal.lit, c.edge, 0.45);
  armorSeg(ctx, -6.2, -4.4, -5.8, -1.4, c.glow, 0.75);
  // 宽大楔形分色高达脚掌
  armorPoly(ctx, [[-7.4, -1.2], [-0.8, -1.4], [1.4, 1.2], [-6.4, 1.4]], c.frameDark, c.edge, 0.52);
  armorPoly(ctx, [[-6.2, -1.0], [-1.8, -1.1], [-0.2, 0.6], [-5.4, 0.7]], pal.lit);

  // 4. 机械细腰 + 宽展分片裙甲（SDEX 黄金倒三角！）
  armorPoly(ctx, [[-2.6, -13.6], [2.8, -13.6], [2.4, -11.0], [-2.4, -11.0]], c.frameDark, c.edge, 0.46);
  armorPoly(ctx, [[-6.6, -12.0], [-1.8, -11.4], [-2.6, -8.2], [-7.4, -9.0]], c.lit, c.edge, 0.48);
  armorPoly(ctx, [[1.8, -11.4], [6.0, -12.0], [6.6, -9.0], [2.4, -8.2]], c.shade, c.edge, 0.48);
  armorPoly(ctx, [[-1.8, -12.0], [1.8, -12.0], [1.2, -8.2], [-1.2, -8.2]], pal.mid, c.edge, 0.48);
  armorSeg(ctx, -0.8, -10.8, 0.0, -9.8, c.accentLit, 0.8);
  armorSeg(ctx, 0.8, -10.8, 0.0, -9.8, c.accentLit, 0.8);

  // 5. 3/4 立体斜切胸甲（驾驶舱脊 + 双进气口 + 发光青蓝胸核）
  armorPoly(ctx, [[-5.2, -17.8], [5.0, -17.8], [3.8, -13.0], [-4.0, -13.0]], pal.mid, c.edge, 0.55);
  armorPoly(ctx, [[-4.8, -17.6], [0.6, -17.6], [0.2, -13.3], [-3.8, -13.3]], pal.lit);
  armorPoly(ctx, [[-1.6, -18.0], [2.2, -18.0], [1.8, -13.4], [-1.4, -13.4]], c.top, c.edge, 0.46);
  armorPoly(ctx, [[-4.0, -16.6], [-2.0, -16.6], [-2.0, -15.1], [-3.8, -15.1]], c.accentLit, c.edge, 0.38);
  armorPoly(ctx, [[2.4, -16.6], [4.0, -16.6], [3.8, -15.1], [2.4, -15.1]], c.accent, c.edge, 0.38);
  ctx.fillStyle = c.glow;
  ctx.fillRect(-0.6, -16.5, 1.8, 1.2);

  // 6. 远侧右臂 + 高机动斜切右肩甲（略向后展，拉出 3/4 层次）
  armorPoly(ctx, [[4.2, -18.8], [9.8, -17.4], [9.0, -13.8], [4.4, -14.6]], c.shade, c.edge, 0.52);
  armorPoly(ctx, [[5.0, -18.4], [9.2, -17.2], [8.6, -15.6], [4.6, -16.4]], c.lit);
  armorPoly(ctx, [[5.4, -14.4], [7.8, -14.2], [9.4, -10.2], [6.6, -10.2]], c.mid, c.edge, 0.5);
  armorPoly(ctx, [[7.2, -10.4], [9.6, -10.2], [9.4, -8.4], [7.0, -8.6]], c.frameDark, c.edge, 0.44);

  // 7. 近侧左臂 + 宽大锐利分层左肩甲（明显前探！）
  armorPoly(ctx, [[-10.4, -18.6], [-4.0, -19.4], [-4.2, -14.2], [-9.8, -14.0]], c.mid, c.edge, 0.55);
  armorPoly(ctx, [[-10.0, -18.4], [-4.2, -19.2], [-4.4, -16.4], [-9.4, -15.8]], c.top);
  armorPoly(ctx, [[-9.6, -15.8], [-4.6, -16.2], [-4.6, -14.6], [-9.4, -14.4]], pal.lit);
  armorPoly(ctx, [[-8.2, -14.0], [-5.4, -14.0], [-5.6, -12.0], [-8.2, -12.0]], c.frameDark);
  armorPoly(ctx, [[-9.0, -12.2], [-5.2, -12.4], [-3.8, -8.4], [-7.8, -8.6]], c.lit, c.edge, 0.52);
  drawHardpointNotch(ctx, -6.8, -10.4, c);
  armorPoly(ctx, [[-6.4, -8.8], [-3.8, -8.6], [-3.6, -6.8], [-6.2, -7.0]], c.frameDark, c.edge, 0.46);

  // 8. 万代 SDEX 宽而锐利的空战高达头雕（宽护颊 + 锋利面罩下巴 + 炽亮青蓝高达双目 + 后掠鹰翼金 V 角！）
  const hy = -22.6;
  armorPoly(ctx, [[-6.0, hy + 1.4], [-6.4, hy - 3.0], [-2.2, hy - 5.4], [3.6, hy - 5.0], [6.0, hy - 1.8], [5.0, hy + 2.4]], c.top, c.edge, 0.56);
  armorPoly(ctx, [[1.2, hy - 4.8], [3.6, hy - 5.0], [6.0, hy - 1.8], [5.0, hy + 2.4], [1.8, hy + 2.5]], c.mid);
  // 宽锐面罩 + 鲜明阵营红/蓝尖下巴
  armorPoly(ctx, [[-2.8, hy + 0.7], [4.4, hy + 0.5], [3.4, hy + 3.6], [-1.8, hy + 3.6]], c.steel, c.edge, 0.46);
  armorPoly(ctx, [[0.2, hy + 2.3], [2.6, hy + 2.3], [2.0, hy + 4.0], [0.6, hy + 4.0]], pal.lit, c.edge, 0.4);
  // 深黑眼眶 + 锐利上挑发光高达双目
  armorPoly(ctx, [[-2.8, hy - 1.3], [5.0, hy - 1.5], [4.6, hy + 0.8], [-2.6, hy + 1.0]], c.frameDark);
  armorPoly(ctx, [[-1.6, hy - 0.7], [0.9, hy - 0.4], [0.5, hy + 0.5], [-1.6, hy + 0.3]], c.visor);
  armorPoly(ctx, [[2.0, hy - 0.5], [4.4, hy - 0.9], [4.0, hy + 0.3], [2.0, hy + 0.4]], c.visor);
  // 额头中央监视器冠 + 宽展鹰翼双 V 天线
  armorPoly(ctx, [[-0.8, hy - 6.0], [2.0, hy - 5.8], [2.6, hy - 2.4], [-0.6, hy - 2.4]], pal.mid, c.edge, 0.44);
  ctx.fillStyle = c.glow;
  ctx.fillRect(0.6, hy - 5.0, 1.5, 1.5);
  armorPoly(ctx, [[1.2, hy - 2.4], [-7.4, hy - 7.4], [-6.0, hy - 8.6], [1.8, hy - 3.8]], c.accentLit, c.edge, 0.44);
  armorPoly(ctx, [[2.0, hy - 2.4], [8.8, hy - 7.2], [7.6, hy - 8.4], [1.6, hy - 3.8]], c.accent, c.edge, 0.44);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   二、时代 7 · 「砧」主战型（armor_anvil · tracked 重装主战机甲 · SDEX 3/4 战姿）
   参考：环太平洋危险流浪者 + 全装甲高达 FA-78 / 重装陆战高达
   特征：超宽双层堡垒重肩甲 + 反应炉胸核 + 粗壮外扩履带推进重腿 + 厚重主战头雕
   ========================================================================= */
function paintMechaAnvil(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getArmorMat(opts.dim);
  const c = getMechaColors('e7', m, opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  armorShadow(ctx, 0.2, 1.8, 13.0, 4.4, opts.airborne);

  // 1. 背部重装双柱装甲背包 + 排气口
  armorPoly(ctx, [[-9.2, -19.8], [-4.2, -21.4], [4.6, -21.2], [8.4, -19.2], [7.2, -12.8], [-8.0, -12.8]], c.shade, c.edge, 0.54);
  armorPoly(ctx, [[-8.0, -22.6], [-5.2, -22.6], [-5.2, -18.8], [-8.0, -18.8]], c.frameMid, c.edge, 0.45);
  armorPoly(ctx, [[4.8, -22.4], [7.4, -22.4], [7.4, -18.8], [4.8, -18.8]], c.frameMid, c.edge, 0.45);

  // 2. 远侧右重腿（外八微后踏，大号履带滑履战靴）
  armorPoly(ctx, [[1.8, -10.8], [5.6, -10.8], [6.8, -6.6], [2.8, -6.8]], c.frameMid, c.edge, 0.48);
  armorPoly(ctx, [[2.4, -7.8], [7.8, -7.4], [9.2, -1.2], [2.6, -1.4]], c.shade, c.edge, 0.56);
  armorPoly(ctx, [[4.0, -8.4], [7.6, -7.6], [7.2, -4.8], [3.6, -5.2]], c.accent, c.edge, 0.45);
  armorPoly(ctx, [[2.0, -1.6], [10.4, -1.2], [11.6, 1.2], [1.8, 1.4]], c.frameDark, c.edge, 0.56);
  armorSeg(ctx, 3.0, 0.5, 10.2, 0.5, c.steel, 0.85);

  // 3. 近侧左重腿（极厚重喇叭装甲小腿 + 外侧集成履带推进块 + 踏地重装巨靴）
  armorPoly(ctx, [[-6.4, -10.8], [-1.8, -10.8], [-2.4, -6.8], [-6.8, -6.8]], c.lit, c.edge, 0.5);
  armorPoly(ctx, [[-8.6, -7.2], [-1.8, -7.4], [-1.4, -1.0], [-9.0, -0.6]], c.mid, c.edge, 0.58);
  armorPoly(ctx, [[-8.2, -7.0], [-4.4, -7.2], [-4.0, -1.2], [-8.4, -0.9]], c.top);
  // 外侧一体式重履带滑行模块（呼应 tracked 设定，保持 100% 重装机甲人形！）
  armorPoly(ctx, [[-10.4, -5.8], [-7.4, -6.0], [-7.2, -0.2], [-10.2, 0.2]], c.frameDark, c.edge, 0.5);
  for (const ty of [-4.6, -3.0, -1.4]) armorSeg(ctx, -9.8, ty, -7.8, ty - 0.2, c.steel, 0.78);
  armorPoly(ctx, [[-6.2, -8.4], [-1.8, -8.2], [-2.0, -5.2], [-6.4, -5.4]], pal.mid, c.edge, 0.48);
  // 重装宽巨脚掌
  armorPoly(ctx, [[-9.4, -1.0], [-0.4, -1.0], [1.6, 1.8], [-9.4, 1.8]], c.frameDark, c.edge, 0.56);
  armorPoly(ctx, [[-8.0, -0.8], [-1.6, -0.8], [-0.2, 0.9], [-8.2, 0.9]], c.lit);
  armorSeg(ctx, -8.6, 1.3, 0.8, 1.3, c.accent, 0.8);

  // 4. 机械重腰 + 厚重五片分体裙甲
  armorPoly(ctx, [[-4.0, -13.6], [4.0, -13.6], [3.6, -10.8], [-3.6, -10.8]], c.frameDark, c.edge, 0.48);
  armorPoly(ctx, [[-8.0, -12.2], [-2.2, -11.6], [-2.8, -8.0], [-8.6, -8.8]], c.lit, c.edge, 0.52);
  armorPoly(ctx, [[2.2, -11.6], [7.8, -12.2], [8.4, -8.8], [2.6, -8.0]], c.shade, c.edge, 0.52);
  armorPoly(ctx, [[-2.2, -12.2], [2.2, -12.2], [1.8, -8.0], [-1.8, -8.0]], pal.mid, c.edge, 0.5);
  armorPoly(ctx, [[-1.0, -11.2], [1.0, -11.2], [0.8, -9.2], [-0.8, -9.2]], c.accentLit);

  // 5. 超厚重堡垒多面胸甲 + 环太平洋涡轮核
  armorPoly(ctx, [[-6.6, -18.2], [6.4, -18.2], [5.2, -13.0], [-5.2, -13.0]], c.mid, c.edge, 0.58);
  armorPoly(ctx, [[-6.2, -18.0], [0.8, -18.0], [0.4, -13.4], [-4.8, -13.4]], c.top);
  armorPoly(ctx, [[-6.2, -18.0], [6.0, -18.0], [5.4, -15.4], [-5.4, -15.4]], pal.mid, c.edge, 0.46);
  armorPoly(ctx, [[-6.0, -17.9], [0.6, -17.9], [0.4, -15.6], [-5.2, -15.6]], pal.lit);
  // 中央发光涡轮反应炉
  ctx.beginPath();
  ctx.arc(0.4, -15.0, 2.0, 0, Math.PI * 2);
  ctx.fillStyle = c.frameDark;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0.4, -15.0, 1.25, 0, Math.PI * 2);
  ctx.fillStyle = c.accentLit;
  ctx.fill();
  armorPoly(ctx, [[-4.8, -15.2], [-2.4, -15.2], [-2.4, -13.8], [-4.6, -13.8]], c.frameDark);
  armorPoly(ctx, [[2.8, -15.2], [4.8, -15.2], [4.6, -13.8], [2.8, -13.8]], c.frameDark);

  // 6. 远侧右重臂 + 厚重右肩甲
  armorPoly(ctx, [[5.2, -19.6], [11.8, -18.0], [11.4, -13.4], [5.6, -14.2]], c.shade, c.edge, 0.56);
  armorPoly(ctx, [[6.0, -19.2], [11.2, -17.8], [10.8, -16.0], [5.8, -16.8]], pal.shade);
  armorPoly(ctx, [[6.6, -13.8], [10.0, -13.4], [11.4, -8.4], [7.4, -8.6]], c.mid, c.edge, 0.54);
  armorPoly(ctx, [[8.0, -8.8], [11.0, -8.6], [10.8, -6.4], [7.8, -6.6]], c.frameDark, c.edge, 0.48);

  // 7. 近侧左重臂 + 标志性「双层堡垒重肩甲」+ 重盾式前臂
  armorPoly(ctx, [[-12.4, -19.0], [-4.8, -20.0], [-5.0, -13.6], [-11.8, -13.4]], c.mid, c.edge, 0.58);
  armorPoly(ctx, [[-12.0, -18.8], [-5.0, -19.6], [-5.2, -16.2], [-11.4, -15.6]], c.top);
  armorPoly(ctx, [[-11.6, -15.6], [-5.4, -16.0], [-5.4, -14.0], [-11.4, -13.8]], pal.lit);
  drawHardpointNotch(ctx, -8.4, -19.5, c);
  armorPoly(ctx, [[-9.6, -13.4], [-6.6, -13.4], [-6.8, -11.4], [-9.6, -11.4]], c.frameDark);
  armorPoly(ctx, [[-10.8, -11.6], [-6.2, -11.8], [-4.6, -7.2], [-9.6, -7.4]], c.lit, c.edge, 0.54);
  drawHardpointNotch(ctx, -7.8, -9.4, c);
  armorPoly(ctx, [[-8.0, -7.6], [-4.8, -7.4], [-4.6, -5.2], [-7.8, -5.4]], c.frameDark, c.edge, 0.5);

  // 8. SDEX 宽厚主战机甲头雕（厚腮重甲 + 炽亮金双目 + 硬朗重装 V 天线）
  const hy = -22.6;
  armorPoly(ctx, [[-6.2, hy + 1.5], [-6.4, hy - 3.2], [-2.0, hy - 5.4], [3.8, hy - 5.2], [6.2, hy - 2.0], [5.4, hy + 2.5]], c.top, c.edge, 0.58);
  armorPoly(ctx, [[1.2, hy - 5.0], [3.8, hy - 5.2], [6.2, hy - 2.0], [5.4, hy + 2.5], [1.8, hy + 2.6]], c.mid);
  armorPoly(ctx, [[-3.4, hy + 0.7], [4.6, hy + 0.5], [3.6, hy + 3.8], [-2.2, hy + 3.8]], c.steel, c.edge, 0.48);
  armorSeg(ctx, -1.0, hy + 2.1, 2.4, hy + 2.1, c.frameDark, 0.75);
  armorPoly(ctx, [[0.0, hy + 2.5], [2.6, hy + 2.5], [2.2, hy + 4.1], [0.4, hy + 4.1]], pal.mid, c.edge, 0.42);
  armorPoly(ctx, [[-3.0, hy - 1.4], [5.2, hy - 1.6], [4.8, hy + 0.8], [-2.8, hy + 1.0]], c.frameDark);
  armorPoly(ctx, [[-1.8, hy - 0.7], [0.9, hy - 0.5], [0.7, hy + 0.4], [-1.7, hy + 0.4]], c.accentLit);
  armorPoly(ctx, [[2.0, hy - 0.6], [4.5, hy - 0.9], [4.2, hy + 0.3], [2.0, hy + 0.4]], c.accentLit);
  armorPoly(ctx, [[-1.2, hy - 6.0], [2.4, hy - 5.8], [3.0, hy - 2.4], [-1.0, hy - 2.4]], pal.mid, c.edge, 0.46);
  ctx.fillStyle = c.visor;
  ctx.fillRect(0.5, hy - 5.0, 1.7, 1.4);
  armorPoly(ctx, [[1.0, hy - 2.4], [-6.0, hy - 6.4], [-4.6, hy - 7.6], [1.6, hy - 3.8]], c.accentLit, c.edge, 0.46);
  armorPoly(ctx, [[2.0, hy - 2.4], [7.8, hy - 6.2], [6.6, hy - 7.4], [1.6, hy - 3.8]], c.accent, c.edge, 0.46);

  ctx.restore();
}

/* =========================================================================
   三、时代 7 · 「炉」支援型（armor_forge · walker 重工支援机甲 · SDEX 3/4 战姿）
   参考：吉姆狙击 II / 杰斯塔 / 环太平洋切尔诺阿尔法
   特征：全景发光青蓝战术大目镜头雕 + 高耸双肩工业武器挂桥 + 动力炉橙黄散热胸窗 + 稳重外八重工双腿
   ========================================================================= */
function paintMechaForge(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getArmorMat(opts.dim);
  const c = getMechaColors('e7', m, opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  armorShadow(ctx, 0.0, 1.6, 12.2, 4.0, opts.airborne);

  // 1. 背部高耸双肩工业武器挂桥（清晰提示「双副武 + 双系统 + 双设备」大平台！）
  armorPoly(ctx, [[-9.0, -16.8], [-9.4, -24.8], [-5.0, -24.8], [-4.6, -16.8]], c.frameMid, c.edge, 0.5);
  armorPoly(ctx, [[4.6, -16.8], [5.0, -24.8], [9.0, -24.8], [8.6, -16.8]], c.frameMid, c.edge, 0.5);
  armorPoly(ctx, [[-9.4, -25.0], [-4.8, -25.0], [-4.8, -23.0], [-9.4, -23.0]], c.accent, c.edge, 0.45);
  armorPoly(ctx, [[4.8, -25.0], [9.2, -25.0], [9.2, -23.0], [4.8, -23.0]], c.accent, c.edge, 0.45);
  drawHardpointNotch(ctx, -7.1, -24.0, c);
  drawHardpointNotch(ctx, 7.0, -24.0, c);

  // 2. 远侧右重工腿（外八微后踏）
  armorPoly(ctx, [[1.6, -10.8], [5.0, -10.8], [6.2, -6.8], [2.6, -6.8]], c.frameMid, c.edge, 0.46);
  armorPoly(ctx, [[2.2, -7.6], [7.2, -7.4], [8.4, -1.2], [2.6, -1.4]], c.shade, c.edge, 0.54);
  armorPoly(ctx, [[3.6, -8.2], [7.0, -7.6], [6.8, -5.0], [3.6, -5.4]], c.accent, c.edge, 0.44);
  armorPoly(ctx, [[2.0, -1.4], [9.2, -1.0], [10.2, 1.2], [1.8, 1.4]], c.frameDark, c.edge, 0.52);

  // 3. 近侧左重工腿（厚实工业护膝 + 外扩小腿装甲 + 稳重大脚掌）
  armorPoly(ctx, [[-5.8, -10.8], [-1.6, -10.8], [-2.2, -6.8], [-6.2, -6.8]], c.lit, c.edge, 0.48);
  armorPoly(ctx, [[-7.6, -7.2], [-1.6, -7.4], [-1.4, -1.0], [-7.8, -0.6]], c.mid, c.edge, 0.56);
  armorPoly(ctx, [[-7.2, -7.0], [-4.0, -7.1], [-3.8, -1.2], [-7.4, -0.8]], c.top);
  armorPoly(ctx, [[-6.0, -8.4], [-1.8, -8.2], [-2.0, -5.2], [-6.2, -5.4]], c.accentLit, c.edge, 0.46);
  armorPoly(ctx, [[-8.0, -1.2], [-0.4, -1.2], [1.2, 1.6], [-8.4, 1.6]], c.frameDark, c.edge, 0.54);
  armorPoly(ctx, [[-7.0, -0.9], [-1.4, -0.9], [-0.2, 0.7], [-7.2, 0.7]], pal.mid);

  // 4. 紧凑工业机械腰 + 分块裙甲
  armorPoly(ctx, [[-3.6, -13.4], [3.6, -13.4], [3.2, -10.8], [-3.2, -10.8]], c.frameDark, c.edge, 0.46);
  armorPoly(ctx, [[-7.2, -12.0], [-1.8, -11.4], [-2.4, -8.2], [-7.6, -9.0]], c.lit, c.edge, 0.5);
  armorPoly(ctx, [[1.8, -11.4], [6.8, -12.0], [7.4, -9.0], [2.4, -8.2]], c.shade, c.edge, 0.5);
  armorPoly(ctx, [[-2.0, -12.0], [2.0, -12.0], [1.6, -8.2], [-1.6, -8.2]], c.accent, c.edge, 0.48);

  // 5. 「炉」重工动力炉宽胸甲
  armorPoly(ctx, [[-6.2, -18.2], [6.2, -18.2], [5.0, -13.0], [-5.0, -13.0]], c.mid, c.edge, 0.56);
  armorPoly(ctx, [[-5.8, -18.0], [0.6, -18.0], [0.2, -13.4], [-4.8, -13.4]], c.top);
  armorPoly(ctx, [[-5.8, -15.4], [5.8, -15.4], [5.4, -13.6], [-5.4, -13.6]], pal.mid);
  armorPoly(ctx, [[-2.8, -17.6], [3.0, -17.6], [2.6, -15.4], [-2.6, -15.4]], c.frameDark, c.edge, 0.44);
  for (const gx of [-1.7, 0.0, 1.7]) armorSeg(ctx, gx, -17.3, gx, -15.7, c.accentLit, 0.85);

  // 6. 远侧右臂 + 工业方肩甲
  armorPoly(ctx, [[5.0, -18.8], [10.6, -17.6], [10.2, -14.0], [5.2, -14.4]], c.shade, c.edge, 0.54);
  armorPoly(ctx, [[5.8, -14.2], [8.8, -14.0], [10.0, -9.4], [6.8, -9.6]], c.mid, c.edge, 0.5);
  armorPoly(ctx, [[7.2, -9.6], [9.8, -9.4], [9.6, -7.6], [7.0, -7.8]], c.frameDark, c.edge, 0.46);

  // 7. 近侧左臂 + 工业平顶护肩 + 工程机械前臂
  armorPoly(ctx, [[-11.0, -18.6], [-4.6, -19.2], [-4.8, -14.0], [-10.4, -14.0]], c.mid, c.edge, 0.56);
  armorPoly(ctx, [[-10.6, -18.4], [-4.8, -19.0], [-5.0, -16.4], [-10.0, -16.0]], c.top);
  armorPoly(ctx, [[-10.2, -15.6], [-5.0, -15.8], [-5.0, -14.4], [-10.0, -14.3]], pal.lit);
  armorPoly(ctx, [[-8.8, -14.0], [-6.0, -14.0], [-6.2, -12.0], [-8.8, -12.0]], c.frameDark);
  armorPoly(ctx, [[-9.8, -12.0], [-5.8, -12.2], [-4.6, -8.0], [-8.8, -8.2]], c.lit, c.edge, 0.52);
  drawHardpointNotch(ctx, -7.4, -10.2, c);
  armorPoly(ctx, [[-7.2, -8.2], [-4.4, -8.0], [-4.2, -6.2], [-7.0, -6.4]], c.frameDark, c.edge, 0.48);

  // 8. SDEX 宽幅全景战术护目镜头雕（吉姆狙击/杰斯塔工业硬核范！）
  const hy = -22.2;
  armorPoly(ctx, [[-5.8, hy + 1.5], [-6.0, hy - 3.2], [-1.6, hy - 5.2], [4.0, hy - 5.0], [6.0, hy - 1.8], [5.2, hy + 2.5]], c.top, c.edge, 0.56);
  armorPoly(ctx, [[1.2, hy - 4.8], [4.0, hy - 5.0], [6.0, hy - 1.8], [5.2, hy + 2.5], [1.8, hy + 2.5]], c.mid);
  // 宽阔发光青蓝全景护目镜
  armorPoly(ctx, [[-2.8, hy - 2.1], [5.4, hy - 2.1], [5.0, hy + 1.5], [-2.4, hy + 1.5]], c.frameDark, c.edge, 0.46);
  armorPoly(ctx, [[-2.1, hy - 1.5], [4.8, hy - 1.5], [4.5, hy + 1.0], [-1.8, hy + 1.0]], c.visor);
  armorSeg(ctx, -1.2, hy - 0.8, 3.6, hy - 0.8, '#ffffff', 0.8);
  armorPoly(ctx, [[-2.0, hy + 1.5], [4.0, hy + 1.5], [3.4, hy + 3.6], [-1.4, hy + 3.6]], c.steel, c.edge, 0.45);
  armorPoly(ctx, [[-0.8, hy - 5.8], [2.6, hy - 5.6], [2.6, hy - 2.6], [-0.8, hy - 2.6]], pal.mid, c.edge, 0.44);
  // 左侧通信长天线
  armorSeg(ctx, -5.2, hy - 2.2, -6.4, hy - 9.4, c.steel, 1.0);
  ctx.beginPath();
  ctx.arc(-6.4, hy - 9.7, 0.9, 0, Math.PI * 2);
  ctx.fillStyle = c.accentLit;
  ctx.fill();

  ctx.restore();
}

/* =========================================================================
   四、时代 8 · 「塔」重型（armor_tower · quad 占 2×2 四足移动要塞机甲 · SDEX 比例）
   参考：《装甲核心》重型四足机甲 Tetrapod + 毁灭/精神力高达
   关键改进：彻底杜绝“坐板凳感”——采用 3/4 视角向四角狠狠张开的反关节机械巨腿 + 中央厚重六边形聚变底盘垂裙！
   ========================================================================= */
function paintMechaTower(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getArmorMat(opts.dim);
  const c = getMechaColors('e8', m, opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 2×2 超重型接地阴影
  armorShadow(ctx, 0.0, 2.6, 23.0, 8.8, opts.airborne);

  /** 绘制装甲核心 Tetrapod 风格斜向张开的重型反关节机械步行腿 */
  const drawSpiderLeg = (
    hipX: number,
    hipY: number,
    kneeX: number,
    kneeY: number,
    footX: number,
    footY: number,
    front: boolean,
  ): void => {
    const colMain = front ? c.top : c.lit;
    const colShade = front ? c.mid : c.shade;
    const dir = footX >= hipX ? 1 : -1;

    // 1. 粗壮上斜装甲股臂（从腰盆向上外张，形成强势霸气的四足弓架！）
    armorPoly(
      ctx,
      [
        [hipX, hipY - 2.0],
        [kneeX - dir * 1.4, kneeY - 2.4],
        [kneeX + dir * 1.6, kneeY + 1.4],
        [hipX + dir * 1.0, hipY + 1.8],
      ],
      colMain,
      c.edge,
      0.56,
    );
    armorSeg(ctx, hipX + dir * 1.2, hipY - 0.2, kneeX, kneeY - 0.5, c.glow, 0.9);

    // 2. 高耸护膝装甲盾 + 发光聚变液压膝关节
    armorPoly(
      ctx,
      [
        [kneeX - dir * 2.4, kneeY - 3.6],
        [kneeX + dir * 3.0, kneeY - 2.2],
        [kneeX + dir * 2.8, kneeY + 2.2],
        [kneeX - dir * 2.0, kneeY + 2.0],
      ],
      front ? pal.mid : c.shade,
      c.edge,
      0.54,
    );
    ctx.beginPath();
    ctx.arc(kneeX, kneeY, 1.55, 0, Math.PI * 2);
    ctx.fillStyle = c.glow;
    ctx.fill();

    // 3. 斜向下外撑的宽阔重甲小腿支柱（绝不垂直下垂！）
    armorPoly(
      ctx,
      [
        [kneeX - dir * 1.8, kneeY + 1.2],
        [kneeX + dir * 2.4, kneeY + 0.4],
        [footX + dir * 3.0, footY - 1.2],
        [footX - dir * 2.4, footY - 1.0],
      ],
      colShade,
      c.edge,
      0.58,
    );
    armorPoly(
      ctx,
      [
        [kneeX - dir * 1.2, kneeY + 1.4],
        [kneeX + dir * 0.6, kneeY + 0.8],
        [footX + dir * 0.8, footY - 1.2],
        [footX - dir * 1.6, footY - 1.0],
      ],
      colMain,
    );

    // 4. 宽大锚地机械三爪巨脚掌
    armorPoly(
      ctx,
      [
        [footX - 4.2, footY - 1.6],
        [footX + 4.4, footY - 1.6],
        [footX + 5.6, footY + 1.2],
        [footX - 5.2, footY + 1.2],
      ],
      c.frameDark,
      c.edge,
      0.55,
    );
    armorPoly(
      ctx,
      [[footX - 2.4, footY - 1.4], [footX + 2.4, footY - 1.4], [footX + 3.0, footY + 0.2], [footX - 2.8, footY + 0.2]],
      front ? c.top : c.mid,
    );
  };

  // 后侧两条张开机械巨腿（左后深处 + 右后深处）
  drawSpiderLeg(-6.6, -13.6, -16.4, -17.2, -21.2, -3.4, false);
  drawSpiderLeg(6.6, -14.0, 16.6, -17.4, 21.0, -4.0, false);

  // 中央低垂厚重的「六边形白瓷要塞底盘与下垂聚变反应裙甲」（彻底填实跨下，稳如山岳！）
  armorPoly(
    ctx,
    [[-11.4, -13.6], [-6.0, -17.4], [6.4, -17.4], [11.6, -13.6], [9.2, -7.2], [0.0, -5.0], [-9.2, -7.2]],
    c.lit,
    c.edge,
    0.62,
  );
  armorPoly(ctx, [[-8.6, -12.6], [8.8, -12.6], [7.2, -7.8], [0.0, -6.2], [-7.2, -7.8]], pal.mid, c.edge, 0.48);
  // 底部下垂聚变能量导流光芯
  armorPoly(ctx, [[-3.4, -11.4], [3.4, -11.4], [2.4, -7.4], [-2.4, -7.4]], c.frameDark);
  ctx.beginPath();
  ctx.arc(0.0, -9.4, 1.9, 0, Math.PI * 2);
  ctx.fillStyle = c.glow;
  ctx.fill();
  armorSeg(ctx, -8.8, -11.8, -3.6, -9.8, c.glow, 1.1);
  armorSeg(ctx, 8.8, -11.8, 3.6, -9.8, c.glow, 1.1);

  // 前侧两条狠狠外张扎地的机械巨腿（左前 + 右前）
  drawSpiderLeg(-5.6, -11.4, -14.8, -11.2, -16.8, 4.0, true);
  drawSpiderLeg(5.8, -11.4, 15.0, -11.2, 17.2, 4.0, true);

  // 背部巨型托卡马克聚变光环（与 E8 聚变圣城完美呼应！）
  ctx.beginPath();
  ctx.ellipse(0.0, -28.0, 14.4, 7.8, 0, Math.PI * 0.9, Math.PI * 2.1);
  ctx.strokeStyle = c.glowSoft;
  ctx.lineWidth = 4.4;
  ctx.stroke();
  ctx.strokeStyle = c.glow;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 上半身：超重型白瓷要塞机甲躯干 + 发光托卡马克胸核
  armorPoly(ctx, [[-4.8, -19.2], [4.8, -19.2], [4.4, -15.4], [-4.4, -15.4]], c.frameDark, c.edge, 0.52);
  armorPoly(ctx, [[-9.6, -27.2], [9.4, -27.2], [7.6, -18.8], [-7.6, -18.8]], c.lit, c.edge, 0.62);
  armorPoly(ctx, [[-9.0, -26.8], [1.0, -26.8], [0.4, -19.2], [-7.2, -19.2]], c.top);
  armorPoly(ctx, [[-9.0, -26.8], [8.8, -26.8], [8.0, -23.4], [-8.0, -23.4]], pal.mid, c.edge, 0.48);
  armorPoly(ctx, [[-8.6, -26.6], [0.8, -26.6], [0.6, -23.6], [-7.8, -23.6]], pal.lit);
  // 托卡马克发光胸核
  ctx.beginPath();
  ctx.arc(0.4, -21.8, 3.4, 0, Math.PI * 2);
  ctx.fillStyle = c.frameDark;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0.4, -21.8, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = c.glowSoft;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0.4, -21.8, 1.45, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // 超巨型双层白瓷要塞肩塔（含对称双主武挂载槽）+ 粗壮双臂
  armorPoly(ctx, [[7.6, -29.8], [17.4, -27.2], [16.6, -20.4], [8.2, -21.4]], c.mid, c.edge, 0.6);
  armorPoly(ctx, [[8.6, -29.2], [16.6, -26.8], [16.0, -24.4], [8.4, -25.4]], c.top);
  drawHardpointNotch(ctx, 13.0, -28.6, c);
  armorPoly(ctx, [[9.6, -21.0], [14.4, -20.6], [15.8, -14.0], [10.8, -14.4]], c.lit, c.edge, 0.56);
  armorPoly(ctx, [[11.4, -14.4], [15.4, -14.0], [15.0, -11.4], [11.2, -11.8]], c.frameDark, c.edge, 0.5);

  armorPoly(ctx, [[-18.0, -28.2], [-7.4, -30.0], [-7.8, -20.8], [-17.2, -20.6]], c.lit, c.edge, 0.62);
  armorPoly(ctx, [[-17.4, -27.8], [-7.8, -29.6], [-8.0, -24.6], [-16.8, -23.8]], c.top);
  armorPoly(ctx, [[-17.0, -23.8], [-8.2, -24.4], [-8.2, -22.2], [-16.8, -21.8]], pal.lit);
  armorSeg(ctx, -15.6, -26.0, -9.2, -27.0, c.glow, 1.15);
  drawHardpointNotch(ctx, -12.6, -29.3, c);
  armorPoly(ctx, [[-14.8, -20.6], [-9.4, -20.6], [-7.8, -13.8], [-13.6, -14.0]], c.top, c.edge, 0.58);
  drawHardpointNotch(ctx, -11.2, -17.2, c);
  armorPoly(ctx, [[-12.0, -14.2], [-8.0, -13.8], [-7.8, -11.2], [-11.8, -11.6]], c.frameDark, c.edge, 0.52);

  // SDEX 宽大威严要塞皇冠头雕
  const hy = -32.6;
  armorPoly(ctx, [[-7.4, hy + 1.8], [-7.8, hy - 4.0], [-2.4, hy - 6.8], [4.6, hy - 6.4], [7.6, hy - 2.4], [6.4, hy + 3.0]], c.top, c.edge, 0.62);
  armorPoly(ctx, [[1.4, hy - 6.2], [4.6, hy - 6.4], [7.6, hy - 2.4], [6.4, hy + 3.0], [2.2, hy + 3.2]], c.mid);
  armorPoly(ctx, [[-3.6, hy + 0.8], [5.4, hy + 0.6], [4.2, hy + 4.6], [-2.4, hy + 4.6]], c.top, c.edge, 0.5);
  armorPoly(ctx, [[0.0, hy + 2.8], [2.8, hy + 2.8], [2.4, hy + 4.9], [0.4, hy + 4.9]], pal.lit, c.edge, 0.44);
  armorPoly(ctx, [[-3.4, hy - 1.6], [6.2, hy - 1.8], [5.8, hy + 1.0], [-3.2, hy + 1.2]], c.frameDark);
  armorPoly(ctx, [[-2.2, hy - 0.8], [1.1, hy - 0.5], [0.7, hy + 0.5], [-2.0, hy + 0.4]], c.visor);
  armorPoly(ctx, [[2.4, hy - 0.6], [5.4, hy - 1.0], [5.0, hy + 0.3], [2.4, hy + 0.5]], c.visor);
  armorPoly(ctx, [[-1.2, hy - 7.8], [2.8, hy - 7.6], [3.4, hy - 3.0], [-1.0, hy - 3.0]], pal.mid, c.edge, 0.48);
  ctx.fillStyle = c.glow;
  ctx.fillRect(0.7, hy - 6.5, 1.9, 2.0);
  armorPoly(ctx, [[1.4, hy - 3.2], [-9.2, hy - 9.4], [-7.4, hy - 10.8], [2.0, hy - 4.8]], '#f5d472', c.edge, 0.48);
  armorPoly(ctx, [[2.4, hy - 3.2], [11.6, hy - 9.2], [10.0, hy - 10.6], [1.8, hy - 4.8]], '#dfb548', c.edge, 0.48);

  ctx.restore();
}

/* =========================================================================
   五、时代 8 · 「蜂群母体」（armor_swarm · hover 裸素体 · 参照《机动战士高达》MSN-04II 夜莺）
   克制减法的纯裸素体设计（把浮游炮群、外挂燃料罐、额外喷口与能量光脉全部留给模块挂件！）：
   - 保留夜莺最具辨识度的骨架与外甲剪影：扁平后掠独眼指挥头雕（深嵌高领零浮空）、
     饱满倾斜弧面胸甲、超长流线前垂重裆甲、光滑流线双侧大肩翼（仅留内凹空置挂载槽缝）、
     干净后尾大裙摆与粗壮钟形外扩重装甲腿；
   - 全机仅头部独眼保持微光，其余能量槽/核心口均为未通电暗钢空槽，为模块装配留足视觉升级空间。
   ========================================================================= */
function paintMechaSwarm(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getArmorMat(opts.dim);
  const c = getMechaColors('e8', m, opts.dim);
  const metalTrim = opts.dim ? '#8d969c' : '#a9b6c0';
  const brassMuted = opts.dim ? '#8c8062' : '#c49d44';
  const line = opts.dim ? 'rgba(26, 30, 34, 0.44)' : 'rgba(18, 22, 28, 0.56)';
  const seam = opts.dim ? 'rgba(26, 30, 34, 0.24)' : 'rgba(16, 20, 26, 0.34)';
  ctx.save();
  ctx.scale(opts.facing, 1);

  /** 沿西北→东南受光方向的金属曲面渐变 */
  const armorGrad = (x0: number, y0: number, x1: number, y1: number, darkBias = false): CanvasGradient => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    if (darkBias) {
      g.addColorStop(0, pal.mid);
      g.addColorStop(0.58, pal.shade);
      g.addColorStop(1, '#261518');
    } else {
      g.addColorStop(0, pal.lit);
      g.addColorStop(0.5, pal.mid);
      g.addColorStop(1, pal.shade);
    }
    return g;
  };

  /** 光滑曲面装甲壳绘制 */
  const fillCurve = (
    draw: () => void,
    fill: string | CanvasGradient,
    stroke?: string,
    lw = 0.36,
  ): void => {
    ctx.beginPath();
    draw();
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  };

  /** 翼脊内凹空置挂槽（素体态平齐贴合翼面，不突兀伸出，装上无人机/蜂群模块后才长出浮游炮！） */
  const drawEmptyDockSlot = (sx: number, sy: number, rot: number): void => {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rot);
    armorPoly(ctx, [[-1.0, -0.35], [1.0, -0.35], [0.85, 0.45], [-0.85, 0.45]], '#1d242c', seam, 0.25);
    ctx.restore();
  };

  // 柔和落地悬停投影
  armorShadow(ctx, -0.8, 2.4, 15.0, 4.8, true);

  ctx.save();
  ctx.translate(0.5, -1.6);

  // ── 1. 干净流线的夜莺后尾大裙摆（去掉外挂燃料罐，留给推进类系统模块！） ────
  fillCurve(
    () => {
      ctx.moveTo(-3.4, -14.0);
      ctx.bezierCurveTo(-9.8, -15.0, -15.4, -12.6, -18.2, -8.2);
      ctx.lineTo(-14.6, -6.4);
      ctx.bezierCurveTo(-10.8, -8.2, -7.0, -8.8, -3.6, -9.2);
    },
    armorGrad(-17, -14, -5, -6, true),
    line,
    0.36,
  );
  ctx.beginPath();
  ctx.moveTo(-6.0, -12.6);
  ctx.quadraticCurveTo(-11.8, -12.6, -15.8, -8.8);
  ctx.strokeStyle = seam;
  ctx.lineWidth = 0.32;
  ctx.stroke();

  // ── 2. 远侧（右）简洁流线大肩翼（去浮游炮、去光脉、去外突喷口群） ──────────
  // 内敛暗钢翼腹阴影舱
  fillCurve(
    () => {
      ctx.moveTo(4.0, -18.4);
      ctx.bezierCurveTo(11.0, -21.6, 17.6, -20.2, 20.6, -15.6);
      ctx.bezierCurveTo(18.2, -12.2, 13.4, -11.4, 6.2, -13.6);
    },
    '#1f262e',
    line,
    0.35,
  );
  // 远翼主曲面外甲壳
  fillCurve(
    () => {
      ctx.moveTo(3.8, -19.6);
      ctx.bezierCurveTo(11.0, -23.2, 18.2, -21.2, 21.4, -16.2);
      ctx.bezierCurveTo(19.2, -13.8, 15.2, -13.2, 11.0, -14.0);
      ctx.quadraticCurveTo(7.4, -14.6, 4.4, -16.0);
    },
    armorGrad(6, -22, 19, -13, true),
    line,
    0.38,
  );
  // 远翼克制分甲刻线 + 3 个平齐内凹空置挂槽
  ctx.beginPath();
  ctx.moveTo(6.2, -18.8);
  ctx.quadraticCurveTo(13.2, -20.2, 19.2, -16.6);
  ctx.strokeStyle = seam;
  ctx.lineWidth = 0.34;
  ctx.stroke();
  drawEmptyDockSlot(9.8, -20.6, 0.14);
  drawEmptyDockSlot(13.4, -20.5, 0.32);
  drawEmptyDockSlot(16.8, -19.4, 0.54);

  // ── 3. 远侧（右）厚重钟形外扩装甲腿 ────────────────────────────────────────
  armorPoly(ctx, [[1.4, -10.8], [5.2, -10.4], [6.4, -6.6], [2.4, -7.0]], c.frameDark, line, 0.35);
  fillCurve(
    () => {
      ctx.moveTo(2.4, -7.8);
      ctx.bezierCurveTo(6.4, -8.4, 8.6, -5.0, 9.8, -0.8);
      ctx.quadraticCurveTo(6.0, 0.2, 2.0, -1.0);
    },
    armorGrad(3, -8, 9, 0, true),
    line,
    0.38,
  );
  armorPoly(ctx, [[3.4, -8.4], [6.8, -7.2], [6.2, -4.8], [3.0, -5.6]], pal.mid, line, 0.32);
  armorPoly(ctx, [[2.2, -1.4], [9.2, -1.2], [11.2, 0.9], [3.0, 1.2]], c.frameDark, line, 0.36);
  armorPoly(ctx, [[4.4, -1.2], [8.8, -0.9], [10.0, 0.5], [4.8, 0.6]], pal.mid);

  // ── 4. 近侧（左）夜莺经典粗壮钟形外扩装甲腿（简洁高质感，无多余挂饰） ───────
  armorPoly(ctx, [[-5.8, -11.0], [-1.2, -10.8], [-2.0, -6.8], [-6.2, -7.2]], pal.mid, line, 0.36);
  armorPoly(ctx, [[-5.6, -10.8], [-3.0, -10.7], [-3.6, -7.0], [-5.8, -7.2]], pal.lit);
  armorPoly(ctx, [[-6.0, -7.4], [-1.8, -7.2], [-2.0, -5.4], [-5.8, -5.6]], c.frameDark);
  fillCurve(
    () => {
      ctx.moveTo(-7.0, -6.8);
      ctx.bezierCurveTo(-8.8, -4.2, -9.8, -1.8, -10.0, -0.2);
      ctx.quadraticCurveTo(-5.2, 0.8, -0.6, -0.8);
      ctx.bezierCurveTo(-1.2, -3.6, -1.4, -5.8, -1.4, -7.2);
    },
    armorGrad(-9, -6, -1, 0, false),
    line,
    0.4,
  );
  // 极简机械分件刻线 + 小腿侧内凹暗钢进气口
  ctx.beginPath();
  ctx.moveTo(-6.6, -6.4);
  ctx.quadraticCurveTo(-7.8, -3.4, -8.0, -0.4);
  ctx.strokeStyle = seam;
  ctx.lineWidth = 0.35;
  ctx.stroke();
  armorPoly(ctx, [[-8.4, -4.0], [-6.8, -4.2], [-7.0, -2.0], [-8.8, -1.8]], c.frameDark, seam, 0.28);
  // 锐利斜角护膝甲
  fillCurve(
    () => {
      ctx.moveTo(-5.4, -8.6);
      ctx.lineTo(-0.4, -7.4);
      ctx.lineTo(-1.2, -4.4);
      ctx.lineTo(-5.8, -5.2);
    },
    armorGrad(-5, -8, -1, -4, false),
    line,
    0.36,
  );
  // 尖锐重型悬浮战靴（去掉夸张底光圈，保持素体克制）
  armorPoly(ctx, [[-9.0, -0.8], [-0.4, -1.0], [2.0, 1.4], [-7.8, 1.6]], c.frameDark, line, 0.38);
  fillCurve(
    () => {
      ctx.moveTo(-7.6, -0.7);
      ctx.lineTo(-1.2, -0.8);
      ctx.lineTo(1.2, 0.9);
      ctx.lineTo(-6.8, 1.0);
    },
    armorGrad(-7, -1, 1, 1, false),
    line,
    0.32,
  );

  // ── 5. 紧凑暗钢机械腰 + 夜莺招牌「超长流线前垂重裆甲 + 弧形重裙甲」 ──────────
  armorPoly(ctx, [[-4.4, -14.8], [4.4, -14.8], [4.0, -11.2], [-4.0, -11.2]], c.frameDark, line, 0.36);
  // 腹部预留的未启动暗钢核心口（装系统/核心模块后再点亮！）
  armorPoly(ctx, [[-1.4, -13.8], [2.0, -13.8], [1.7, -12.4], [-1.1, -12.4]], c.frameMid, line, 0.28);
  ctx.beginPath();
  ctx.arc(0.3, -13.1, 0.55, 0, Math.PI * 2);
  ctx.fillStyle = '#192026';
  ctx.fill();

  // 左右曲面重裙甲（极简干净）
  fillCurve(
    () => {
      ctx.moveTo(-8.0, -12.4);
      ctx.quadraticCurveTo(-4.6, -12.8, -1.6, -11.6);
      ctx.lineTo(-2.6, -7.2);
      ctx.quadraticCurveTo(-7.0, -7.2, -9.4, -8.8);
    },
    armorGrad(-8, -12, -3, -7, false),
    line,
    0.38,
  );
  ctx.beginPath();
  ctx.moveTo(-7.6, -9.0);
  ctx.lineTo(-3.2, -8.4);
  ctx.strokeStyle = seam;
  ctx.lineWidth = 0.32;
  ctx.stroke();

  fillCurve(
    () => {
      ctx.moveTo(1.8, -11.6);
      ctx.quadraticCurveTo(5.0, -12.4, 7.8, -12.0);
      ctx.lineTo(8.4, -8.4);
      ctx.quadraticCurveTo(5.8, -7.2, 2.4, -7.2);
    },
    armorGrad(2, -12, 8, -7, true),
    line,
    0.38,
  );

  // 夜莺超长流线前垂重裆甲（纯净金属曲面 + 克制中缝暗槽，去掉多余发光条）
  fillCurve(
    () => {
      ctx.moveTo(-2.2, -12.6);
      ctx.lineTo(3.2, -12.6);
      ctx.bezierCurveTo(4.3, -9.8, 4.4, -7.4, 3.5, -5.6);
      ctx.lineTo(1.2, -4.2);
      ctx.lineTo(-1.3, -5.8);
      ctx.bezierCurveTo(-2.2, -7.8, -2.4, -10.2, -2.2, -12.6);
    },
    armorGrad(-2, -12, 4, -4, false),
    line,
    0.4,
  );
  armorPoly(ctx, [[0.2, -11.4], [1.8, -11.4], [2.0, -6.4], [1.0, -5.2], [0.2, -6.4]], c.frameDark, seam, 0.28);
  armorSeg(ctx, 1.0, -10.8, 1.0, -6.0, metalTrim, 0.45);

  // ── 6. 饱满重装曲面胸甲 + 超高流线护颈衣领 + 实心机械颈座（零浮空！） ──────────
  fillCurve(
    () => {
      ctx.moveTo(-6.8, -19.2);
      ctx.bezierCurveTo(-3.2, -21.2, 3.4, -21.0, 6.8, -19.0);
      ctx.lineTo(5.2, -13.8);
      ctx.quadraticCurveTo(0.2, -13.2, -5.2, -13.8);
    },
    armorGrad(-6, -21, 6, -14, false),
    line,
    0.42,
  );
  // 简洁驾驶舱装甲脊 + 双侧内凹暗钢进气口（未点亮）
  armorPoly(ctx, [[-1.4, -19.8], [2.4, -19.8], [1.9, -14.4], [-1.2, -14.4]], c.frameDark, line, 0.32);
  armorPoly(ctx, [[-0.9, -19.2], [1.9, -19.2], [1.6, -15.4], [-0.8, -15.4]], pal.lit, seam, 0.26);
  armorPoly(ctx, [[-5.0, -17.5], [-2.2, -17.7], [-2.2, -16.2], [-4.8, -16.0]], c.frameDark, seam, 0.26);
  armorPoly(ctx, [[3.0, -17.7], [5.2, -17.4], [5.0, -16.0], [3.0, -16.2]], c.frameDark, seam, 0.26);

  // ★ 超高立体护颈装甲领 + 实心暗钢颈柱（零浮空缝隙！）
  fillCurve(
    () => {
      ctx.moveTo(-5.6, -19.4);
      ctx.lineTo(-4.8, -22.2);
      ctx.quadraticCurveTo(-0.4, -22.8, 3.8, -22.0);
      ctx.lineTo(4.8, -19.2);
      ctx.lineTo(2.4, -18.6);
      ctx.lineTo(-3.2, -18.6);
    },
    armorGrad(-5, -22, 4, -19, true),
    line,
    0.38,
  );
  armorPoly(ctx, [[-2.5, -18.8], [2.7, -18.8], [2.3, -22.0], [-2.3, -22.0]], '#1f252c', line, 0.32);
  armorSeg(ctx, -1.0, -19.0, -1.0, -21.5, c.frameMid, 0.6);
  armorSeg(ctx, 1.2, -19.0, 1.2, -21.5, c.frameMid, 0.6);

  // ── 7. 厚重装甲机械双臂（自然垂于大肩翼下方，前臂留简洁空置硬点刻槽） ─────────
  armorPoly(ctx, [[5.4, -16.8], [8.2, -16.2], [9.6, -10.6], [6.6, -10.8]], pal.shade, line, 0.36);
  armorPoly(ctx, [[6.8, -12.2], [9.3, -11.9], [9.6, -10.2], [7.0, -10.4]], c.frameMid, seam, 0.28);
  armorPoly(ctx, [[7.4, -10.5], [9.5, -10.3], [9.3, -8.8], [7.2, -9.0]], c.frameDark, line, 0.34);

  armorPoly(ctx, [[-7.4, -16.8], [-5.2, -16.8], [-5.4, -14.2], [-7.6, -14.2]], c.frameDark, line, 0.32);
  fillCurve(
    () => {
      ctx.moveTo(-9.0, -14.6);
      ctx.lineTo(-4.8, -14.8);
      ctx.lineTo(-3.8, -9.6);
      ctx.lineTo(-8.4, -9.8);
    },
    armorGrad(-9, -14, -4, -10, false),
    line,
    0.38,
  );
  armorSeg(ctx, -8.2, -10.4, -4.2, -10.2, metalTrim, 0.5);
  armorPoly(ctx, [[-6.8, -9.8], [-4.2, -9.6], [-4.0, -7.8], [-6.6, -8.0]], c.frameDark, line, 0.36);

  // ── 8. 近侧（左）夜莺大曲面肩翼（极致干净减法版：流畅大弧面 + 内凹空置挂载槽！） ─
  armorPoly(ctx, [[-6.8, -20.2], [-3.8, -20.4], [-3.8, -17.2], [-7.0, -17.4]], c.frameDark, line, 0.36);
  // 内敛暗钢翼腹舱（去掉四枚外突大金喷口，留给推进器/设备模块！）
  fillCurve(
    () => {
      ctx.moveTo(-4.8, -18.6);
      ctx.bezierCurveTo(-12.2, -21.8, -19.2, -19.8, -22.0, -14.8);
      ctx.bezierCurveTo(-19.4, -11.2, -14.0, -10.4, -5.8, -13.6);
    },
    '#1e252d',
    line,
    0.38,
  );
  // 巨翼主曲面外装甲壳（纯粹优雅的夜莺流线大弧度！）
  fillCurve(
    () => {
      ctx.moveTo(-4.2, -20.0);
      ctx.bezierCurveTo(-12.0, -23.8, -19.6, -21.4, -22.6, -15.6);
      ctx.bezierCurveTo(-20.2, -13.0, -16.0, -12.4, -11.2, -13.4);
      ctx.quadraticCurveTo(-7.2, -14.2, -4.4, -16.0);
    },
    armorGrad(-18, -23, -6, -12, false),
    line,
    0.42,
  );
  // 自然金属曲面高光带
  fillCurve(
    () => {
      ctx.moveTo(-5.4, -20.0);
      ctx.bezierCurveTo(-12.2, -23.0, -18.4, -20.8, -21.0, -16.4);
      ctx.lineTo(-19.6, -15.6);
      ctx.bezierCurveTo(-17.2, -19.2, -11.6, -20.8, -5.8, -18.6);
    },
    pal.lit,
  );
  // 精致曲面分甲刻线（零夸张青蓝条，极度耐看的高级素体！）
  ctx.beginPath();
  ctx.moveTo(-6.2, -18.2);
  ctx.quadraticCurveTo(-13.8, -19.8, -20.2, -16.0);
  ctx.moveTo(-10.8, -13.6);
  ctx.lineTo(-12.2, -21.0);
  ctx.moveTo(-15.4, -13.0);
  ctx.lineTo(-16.8, -19.6);
  ctx.strokeStyle = seam;
  ctx.lineWidth = 0.34;
  ctx.stroke();
  // 翼脊 4 个平齐内凹的空置浮游炮/设备挂载接口（装上蜂群/母舱模块时，浮游炮从这几个槽位长出来！）
  drawEmptyDockSlot(-8.4, -20.8, -0.10);
  drawEmptyDockSlot(-11.8, -21.1, -0.24);
  drawEmptyDockSlot(-15.2, -20.6, -0.42);
  drawEmptyDockSlot(-18.2, -19.2, -0.64);

  // ── 9. 夜莺标志性「扁平后掠尖锐鸭嘴独眼头雕」（深嵌衣领，全机唯一一点冷峻独眼微光） ──
  const hy = -21.4;
  armorPoly(ctx, [[-2.4, -19.4], [2.6, -19.4], [2.0, -18.5], [-2.0, -18.5]], pal.lit, line, 0.3);
  fillCurve(
    () => {
      ctx.moveTo(-5.8, hy + 0.6);
      ctx.bezierCurveTo(-4.4, hy - 2.6, -0.4, hy - 3.0, 2.2, hy - 2.2);
      ctx.lineTo(4.6, hy - 0.5);
      ctx.lineTo(3.8, hy + 1.4);
      ctx.lineTo(-2.6, hy + 1.8);
    },
    armorGrad(-4, hy - 3, 4, hy + 2, false),
    line,
    0.4,
  );
  fillCurve(
    () => {
      ctx.moveTo(-4.8, hy + 0.1);
      ctx.quadraticCurveTo(-2.2, hy - 2.5, 1.8, hy - 2.0);
      ctx.lineTo(3.2, hy - 1.0);
      ctx.lineTo(-1.4, hy - 0.8);
    },
    pal.lit,
  );
  // 纤细深黑独眼缝 + 唯一冷峻青白独眼监视器
  armorPoly(ctx, [[-1.6, hy - 0.75], [4.3, hy - 0.85], [4.1, hy + 0.1], [-1.4, hy + 0.2]], '#14191f');
  ctx.beginPath();
  ctx.ellipse(2.3, hy - 0.35, 0.82, 0.36, 0, 0, Math.PI * 2);
  ctx.fillStyle = c.glow;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(2.4, hy - 0.35, 0.24, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  // 鸭嘴面罩下巴（严密承接护颈）
  armorPoly(ctx, [[-1.2, hy + 0.2], [4.2, hy + 0.05], [3.4, hy + 1.7], [-0.8, hy + 1.8]], pal.lit, line, 0.32);
  armorPoly(ctx, [[0.8, hy + 0.9], [3.2, hy + 0.8], [2.7, hy + 1.8], [1.0, hy + 1.85]], c.frameDark);
  // 克制锋利的指挥官后掠刀片角（低调哑金/钛色）
  armorPoly(ctx, [[1.4, hy - 2.0], [-3.8, hy - 5.2], [-2.8, hy - 5.6], [2.3, hy - 2.2]], brassMuted, line, 0.3);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   六、时代 8 · 「猎手」高速（armor_hunter · hover 超高速刃翼王牌机甲 · SDEX 3/4 战姿）
   参考：巴巴托斯 / 巴耶力 / 00 量子型 + 摩动核锋芒国模
   特征：前掠高能光刃翼 + 极度锋利上翘刃肩 + 饱满尖膝外扩高速双腿 + 超长双层王牌 V-Fin 金角！
   ========================================================================= */
function paintMechaHunter(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getArmorMat(opts.dim);
  const c = getMechaColors('e8', m, opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  armorShadow(ctx, 0.4, 2.2, 11.2, 3.6, true);

  ctx.save();
  ctx.translate(0, -2.0);

  // 1. 双锋锐前掠光刃推进翼
  armorPoly(ctx, [[2.6, -16.6], [14.4, -27.2], [11.8, -18.8], [3.6, -14.0]], c.mid, c.edge, 0.52);
  armorSeg(ctx, 4.6, -17.4, 13.4, -25.8, c.glow, 1.35);
  armorPoly(ctx, [[-2.4, -17.2], [-16.6, -26.8], [-12.4, -17.2], [-3.6, -13.6]], c.top, c.edge, 0.56);
  armorPoly(ctx, [[-4.4, -17.6], [-14.2, -24.4], [-11.4, -18.6], [-4.8, -15.4]], pal.lit);
  armorSeg(ctx, -4.2, -18.0, -16.0, -26.2, c.glow, 1.5);
  armorPoly(ctx, [[-5.8, -14.0], [-12.0, -10.4], [-7.8, -10.0], [-4.0, -12.8]], c.glowSoft);

  // 2. 凌厉外八高速双腿（外扩锋锐腿甲 + 超长尖膝刺 + 锐尖战靴）
  armorPoly(ctx, [[1.6, -10.8], [4.8, -10.4], [7.6, -2.0], [3.4, -2.4]], c.mid, c.edge, 0.52);
  armorPoly(ctx, [[4.2, -8.8], [7.8, -7.6], [6.2, -5.2], [3.8, -6.4]], pal.shade, c.edge, 0.44);
  armorPoly(ctx, [[3.6, -2.4], [7.6, -2.0], [9.8, 0.4], [5.0, 0.6]], c.frameDark, c.edge, 0.48);

  armorPoly(ctx, [[-5.0, -10.8], [-1.4, -10.8], [-2.4, -6.6], [-5.6, -6.8]], c.top, c.edge, 0.5);
  armorPoly(ctx, [[-7.0, -6.6], [-1.4, -6.8], [-1.6, -1.4], [-6.8, -0.8]], c.lit, c.edge, 0.55);
  armorPoly(ctx, [[-6.4, -6.4], [-3.6, -6.5], [-3.6, -1.4], [-6.2, -1.0]], c.top);
  armorPoly(ctx, [[-4.6, -9.0], [0.4, -7.2], [-1.8, -4.4], [-4.8, -5.6]], pal.lit, c.edge, 0.46);
  armorSeg(ctx, -5.0, -5.0, -4.6, -1.6, c.glow, 0.9);
  armorPoly(ctx, [[-6.8, -1.4], [-1.4, -1.6], [1.4, 1.2], [-5.8, 1.2]], c.frameDark, c.edge, 0.52);
  armorPoly(ctx, [[-5.6, -1.1], [-2.0, -1.2], [-0.2, 0.6], [-4.8, 0.6]], pal.lit);

  // 3. 巴巴托斯式收紧露骨内构蜂腰 + 锋利分片裙甲
  armorPoly(ctx, [[-2.4, -13.8], [2.4, -13.8], [2.0, -10.8], [-2.0, -10.8]], c.frameDark, c.edge, 0.46);
  armorSeg(ctx, -1.0, -13.4, -0.8, -11.2, c.steel, 0.78);
  armorSeg(ctx, 1.0, -13.4, 0.8, -11.2, c.steel, 0.78);
  armorPoly(ctx, [[-6.4, -12.0], [-1.6, -11.4], [-2.8, -7.8], [-7.6, -9.2]], c.top, c.edge, 0.5);
  armorPoly(ctx, [[1.6, -11.4], [6.2, -12.0], [7.2, -9.2], [2.6, -7.8]], c.mid, c.edge, 0.5);
  armorPoly(ctx, [[-1.6, -11.8], [1.6, -11.8], [1.1, -8.2], [-1.1, -8.2]], pal.lit, c.edge, 0.46);

  // 4. 锋芒倒三角胸甲
  armorPoly(ctx, [[-5.2, -18.0], [5.2, -18.0], [3.8, -13.4], [-3.8, -13.4]], c.top, c.edge, 0.56);
  armorPoly(ctx, [[-4.8, -17.8], [4.8, -17.8], [4.0, -15.2], [-4.0, -15.2]], pal.mid, c.edge, 0.45);
  armorPoly(ctx, [[-4.6, -17.6], [0.6, -17.6], [0.4, -15.4], [-3.8, -15.4]], pal.lit);
  armorPoly(ctx, [[-1.3, -16.8], [1.5, -16.8], [0.9, -14.0], [-0.9, -14.0]], c.glow, c.edge, 0.4);

  // 5. 极锋利上翘刃形肩甲 + 双臂
  armorPoly(ctx, [[4.2, -18.6], [11.2, -19.6], [9.4, -14.0], [4.6, -14.6]], c.mid, c.edge, 0.54);
  armorPoly(ctx, [[5.4, -14.2], [7.8, -14.0], [9.4, -9.8], [6.8, -10.0]], c.lit, c.edge, 0.5);
  armorPoly(ctx, [[7.2, -10.0], [9.6, -9.8], [9.4, -8.2], [7.0, -8.4]], c.frameDark, c.edge, 0.45);

  armorPoly(ctx, [[-12.2, -20.0], [-4.0, -19.2], [-4.4, -14.2], [-10.0, -14.2]], c.top, c.edge, 0.56);
  armorPoly(ctx, [[-11.2, -19.0], [-4.4, -18.6], [-4.6, -16.4], [-9.8, -16.2]], pal.lit);
  armorSeg(ctx, -10.6, -17.6, -5.0, -17.4, c.glow, 0.9);
  armorPoly(ctx, [[-8.6, -14.0], [-5.4, -14.0], [-4.0, -9.0], [-7.4, -9.2]], c.top, c.edge, 0.52);
  drawHardpointNotch(ctx, -6.6, -11.2, c);
  armorPoly(ctx, [[-6.4, -9.2], [-3.8, -9.0], [-3.6, -7.4], [-6.2, -7.6]], c.frameDark, c.edge, 0.46);

  // 6. SDEX 王牌刺客宽锋头雕 + 双层超霸气黄金王牌 V-Fin 天线！
  const hy = -22.8;
  armorPoly(ctx, [[-5.8, hy + 1.4], [-6.2, hy - 3.2], [-1.8, hy - 5.6], [3.8, hy - 5.2], [6.0, hy - 1.8], [4.8, hy + 2.4]], c.top, c.edge, 0.56);
  armorPoly(ctx, [[1.2, hy - 5.0], [3.8, hy - 5.2], [6.0, hy - 1.8], [4.8, hy + 2.4], [1.6, hy + 2.5]], c.mid);
  armorPoly(ctx, [[-2.8, hy + 0.6], [4.2, hy + 0.4], [3.2, hy + 3.7], [-1.6, hy + 3.7]], c.top, c.edge, 0.46);
  armorPoly(ctx, [[0.2, hy + 2.3], [2.4, hy + 2.3], [1.8, hy + 4.1], [0.4, hy + 4.1]], pal.lit, c.edge, 0.4);
  armorPoly(ctx, [[-2.8, hy - 1.4], [5.0, hy - 1.6], [4.6, hy + 0.8], [-2.6, hy + 1.0]], c.frameDark);
  armorPoly(ctx, [[-1.6, hy - 0.8], [0.9, hy - 0.3], [0.5, hy + 0.4], [-1.6, hy + 0.2]], c.visor);
  armorPoly(ctx, [[2.0, hy - 0.4], [4.4, hy - 1.0], [4.0, hy + 0.3], [2.0, hy + 0.4]], c.visor);
  armorPoly(ctx, [[-0.6, hy - 6.2], [2.0, hy - 6.0], [2.4, hy - 2.4], [-0.4, hy - 2.4]], pal.mid, c.edge, 0.44);
  ctx.fillStyle = c.glow;
  ctx.fillRect(0.6, hy - 5.1, 1.4, 1.5);
  armorPoly(ctx, [[1.2, hy - 2.4], [-8.8, hy - 8.8], [-7.4, hy - 10.2], [1.8, hy - 4.0]], '#f6d574', c.edge, 0.46);
  armorPoly(ctx, [[2.0, hy - 2.4], [10.4, hy - 8.6], [9.0, hy - 10.0], [1.6, hy - 4.0]], '#dfb446', c.edge, 0.46);
  armorPoly(ctx, [[1.2, hy - 2.8], [-4.8, hy - 5.0], [-4.2, hy - 6.0], [1.4, hy - 3.8]], c.top, c.edge, 0.38);
  armorPoly(ctx, [[2.0, hy - 2.8], [6.8, hy - 5.0], [6.2, hy - 6.0], [1.8, hy - 3.8]], c.top, c.edge, 0.38);

  ctx.restore();
  ctx.restore();
}

export const SDEX_MECHA_FRAME_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  armor_hawk: { paint: paintMechaHawk, ringRx: 12.8, ringRy: 5.5, barY: 5.8, hitTop: 31 },
  armor_anvil: { paint: paintMechaAnvil, ringRx: 14.2, ringRy: 5.9, barY: 6.4, hitTop: 31 },
  armor_forge: { paint: paintMechaForge, ringRx: 13.4, ringRy: 5.6, barY: 6.2, hitTop: 31 },
  armor_tower: { paint: paintMechaTower, ringRx: 25.0, ringRy: 10.4, barY: 9.2, hitTop: 44 },
  armor_swarm: { paint: paintMechaSwarm, ringRx: 15.2, ringRy: 6.2, barY: 6.4, hitTop: 31 },
  armor_hunter: { paint: paintMechaHunter, ringRx: 13.4, ringRy: 5.6, barY: 6.0, hitTop: 33 },
};
