/**
 * 「奇想」（Fantasy）时代 5（7 个单位）与时代 6（4 个单位）共 11 个顶级兵种与英雄的
 * 斜俯视 3D 微缩绘制模块。
 *
 * 严格遵循解剖对称（四足 + 对称拱翼 / 背后左右对称展翼）、无缝腰腿衔接、实心颈部与完整双臂规范，
 * 释放时代 5–6 终极史诗视觉表现力：
 *
 * 时代 5（7）：
 *   1. unicorn-knight    独角兽重骑士（460金 · 135血/15甲/10魔抗/6速 · 冲锋/圣洁免疫）
 *   2. stone-giant       石巨人（520金 · 520血/13甲/4魔抗/2速 · 活体山岳）
 *   3. bone-dragon       骷髅飞龙（430金 · 空 · 攻城大师）
 *   4. demon             恶魔（400金 · 空/火魔 · 亡语爆炸/召唤小恶魔）
 *   5. elf-queen         精灵女王（560金 · 时代 5 英雄 · 射程 6 / 林海）
 *   6. archmage          至尊法师（640金 · 时代 5 英雄 · 36魔攻/溅射2/转属性）
 *   7. angel             天使（600金 · 151血 · 时代 5 英雄 · 空 · 治疗光环/降临）
 *
 * 时代 6（4）：
 *   8. sword-saint       圣剑勇者（620金 · 时代 6 英雄 · 直线溅射/圣剑觉醒）
 *   9. evil-dragon-king  邪龙王（700金 · 时代 6 英雄 · 空 · 暗魔30/陨卵）
 *  10. dragon-egg        魔龙卵（60金 · 召唤 · 25甲/12魔抗/140血 · 孵化魔龙）
 *  11. magic-dragon      魔龙（300金 · 召唤 · 空 · 34攻/22魔/150血）
 */

import type { Unit } from '../core/types.ts';
import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import { breathe } from './idle.ts';
import { drawQuadrupedLeg, drawWingGust, flapPhase, frontWingPt, magicGlow, quadrupedGait, sideWingPt, wingStroke, type WingKinematics } from './combat-fantasy.ts';
import { ARCHMAGE_CYCLE, ELEMENT_VISUALS, archmageOrbitState } from './hero-fx.ts';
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
   1. 独角兽重骑士（unicorn-knight · E5 · 460 金 · 135血/15甲/10魔抗/6速 · 圣洁免疫）
   圣白四足鎏金独角兽战马（螺旋圣金独角 + 淡青圣洁微晕）+ 银翼白金全甲重骑 + 水晶圣骑枪与圣盾
   ========================================================================= */
function paintUnicornKnight(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const uniLit = opts.dim ? '#d8d6d0' : '#ffffff';
  const uniMid = opts.dim ? '#b9b8b2' : '#e4ebf2';
  const uniShade = opts.dim ? '#8d8e8a' : '#b2c0cf';
  const holyGlow = opts.dim ? 'rgba(185, 205, 210, 0.28)' : 'rgba(176, 244, 255, 0.42)';
  const q = quadrupedGait(opts, { style: 'horse', hipX: [-7.6, -5.7, 5.3, 6.1], hipY: -6.2, groundY: [-0.55, 1.1], reach: 1.08 });
  const f = opts.pose?.joints?.front;
  const thrust = f ? f.strike * 7.4 - f.load * 3.0 : 0;
  const fl = opts.idle?.wind ?? 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.2 + q.surgeX * 0.45, 1.3, 12.6 * q.shadowScale, 4.6 * q.shadowScale, 0.34);

  const beginBody = () => {
    ctx.save();
    if (q.active) {
      ctx.translate(q.surgeX, q.bob);
      ctx.translate(0, -10.0);
      ctx.rotate(q.pitch);
      ctx.translate(0, 10.0);
    } else {
      breathe(ctx, opts.idle);
    }
  };

  // 飘逸银白独角兽长尾
  beginBody();
  ctx.save();
  ctx.translate(-10.2, -12.0);
  ctx.rotate(fl * 0.16 + q.tailSwing);
  ctx.translate(10.2, 12.0);
  poly(ctx, [[-10.2, -12.0], [-15.8, -10.2], [-16.6, -5.8], [-13.4, -6.8], [-10.8, -9.8]], uniLit, m.edgeSoft, 0.48);
  ctx.restore();
  ctx.restore();

  // 远侧前后双圣白马腿（迅疾四拍驰骋！）
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[0], m.edge, uniShade, m.goldMid, 2.35, 1.5);
    drawQuadrupedLeg(ctx, q.legs[2], m.edge, uniShade, m.goldMid, 2.35, 1.5);
  } else {
    poly(ctx, [[-8.6, -6.4], [-6.6, -6.4], [-8.8, -0.6], [-10.2, -1.0]], uniShade, m.edge, 0.5);
    poly(ctx, [[4.2, -6.4], [6.4, -6.4], [10.0, -2.0], [8.2, -1.0]], uniShade, m.edge, 0.5);
  }

  // 健壮纯白独角兽躯干 + 垂地白金阵营锦缎重马甲
  beginBody();
  poly(ctx, [[-10.4, -13.2], [-2.8, -14.0], [6.2, -13.4], [9.4, -10.4], [8.0, -5.8], [-8.6, -5.8], [-10.8, -9.0]], uniMid, m.edge, 0.6);
  poly(ctx, [[-10.6, -13.0], [8.6, -12.6], [9.6, -5.8], [4.2, -6.4], [-4.8, -6.4], [-11.0, -6.4]], pal.mid, m.goldLit, 0.68);
  poly(ctx, [[-10.2, -12.8], [0.4, -12.7], [-0.4, -6.6], [-10.6, -6.6]], pal.lit);
  poly(ctx, [[4.8, -13.0], [9.2, -12.2], [9.6, -8.4], [5.2, -8.8]], uniLit, m.goldLit, 0.52);
  ctx.restore();

  // 近侧前后双圣白飞蹄（金蹄奔腾！）
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[1], m.edge, uniLit, m.goldLit, 2.45, 1.58);
    drawQuadrupedLeg(ctx, q.legs[3], m.edge, uniLit, m.goldLit, 2.45, 1.58);
  } else {
    poly(ctx, [[-6.8, -5.8], [-4.6, -5.8], [-5.2, 1.0], [-7.2, 1.0]], uniLit, m.edge, 0.52);
    poly(ctx, [[-7.3, 0.6], [-5.1, 0.6], [-5.0, 1.8], [-7.3, 1.8]], m.goldLit);
    poly(ctx, [[5.0, -6.2], [7.2, -6.2], [11.0, -2.6], [9.2, -1.0], [7.4, 1.0], [5.6, 0.8], [7.0, -2.4]], uniLit, m.edge, 0.52);
    poly(ctx, [[5.5, 0.5], [7.5, 0.7], [7.4, 1.8], [5.4, 1.6]], m.goldLit);
  }

  // 独角兽长颈独角 + 白金圣重骑手
  beginBody();
  ctx.save();
  ctx.translate(7.4, -12.6);
  ctx.rotate(q.neckPitch + (!q.active && opts.idle ? Math.sin(opts.idle.wheel * 1.4) * 0.035 : 0));
  ctx.translate(-7.4, 12.6);
  poly(ctx, [[4.8, -13.0], [8.2, -20.2], [11.8, -19.4], [10.0, -11.4]], uniLit, m.edge, 0.56);
  poly(ctx, [[4.6, -13.2], [7.4, -20.2], [5.8, -18.8], [3.6, -15.4]], holyGlow);
  poly(ctx, [[8.2, -20.2], [11.8, -19.6], [14.4, -15.6], [12.4, -14.4], [9.2, -16.4]], uniLit, m.edge, 0.54);
  ctx.beginPath();
  ctx.arc(14.6, -23.0, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = holyGlow;
  ctx.fill();
  magicGlow(ctx, opts, 14.6, -23.0, 4.4, '#b0f4ff', 0.4);
  poly(ctx, [[10.8, -19.8], [16.8, -25.8], [12.4, -18.8]], m.goldLit, m.edge, 0.48);
  strokeSeg(ctx, 11.4, -19.4, 16.0, -24.8, '#ffffff', 0.55);
  ctx.restore();

  poly(ctx, [[-1.8, -13.2], [1.6, -13.0], [2.2, -6.8], [-0.4, -6.8]], uniMid, m.edge, 0.48);
  ctx.save();
  if (q.riderLean || q.riderBob) {
    ctx.translate(0, -13.2 + q.riderBob);
    ctx.rotate(q.riderLean);
    ctx.translate(0, 13.2);
  }
  ctx.save();
  ctx.translate(-2.8, -19.8);
  ctx.rotate(fl * 0.14 + q.tailSwing * 0.6);
  ctx.translate(2.8, 19.8);
  poly(ctx, [[-2.8, -19.8], [-9.4, -16.6], [-8.0, -12.0], [-2.8, -13.2]], pal.mid, m.goldLit, 0.52);
  ctx.restore();
  poly(ctx, [[-3.2, -20.4], [2.8, -20.0], [2.4, -12.6], [-3.0, -12.8]], uniLit, m.goldLit, 0.58);
  poly(ctx, [[-1.6, -19.6], [1.6, -19.4], [1.4, -13.0], [-1.6, -13.2]], pal.mid);
  poly(ctx, [[-1.4, -21.2], [1.6, -21.0], [1.8, -19.8], [-1.6, -20.0]], uniShade);
  poly(ctx, [[-2.0, -22.8], [-1.6, -25.4], [0.4, -26.8], [2.2, -25.0], [2.4, -22.6], [1.4, -21.0], [-1.4, -21.0]], uniLit, m.goldLit, 0.56);
  poly(ctx, [[-1.6, -25.4], [-5.2, -28.0], [-2.6, -23.8]], uniLit, m.goldLit, 0.42);
  strokeSeg(ctx, -0.4, -23.0, 2.0, -23.0, m.ironDark, 0.72);

  ctx.save();
  ctx.translate(thrust, -thrust * 0.14);
  if (f) {
    ctx.translate(3.0, -16.4);
    ctx.rotate(f.strike * 0.12 - f.load * 0.1);
    ctx.translate(-3.0, 16.4);
  }
  poly(ctx, [[1.8, -18.8], [3.6, -18.4], [5.8, -16.0], [4.4, -14.8]], uniLit, m.edge, 0.46);
  poly(ctx, [[16.4, -17.0], [11.2, -16.4 + fl * 1.0], [12.6, -15.0 + fl * 0.7], [11.0, -13.6 + fl * 1.1], [16.0, -15.6]], pal.lit, m.goldLit, 0.44);
  strokeSeg(ctx, -6.2, -14.6, 18.6, -17.4, m.edge, 2.2);
  strokeSeg(ctx, -6.2, -14.6, 18.6, -17.4, m.goldLit, 1.18);
  poly(ctx, [[18.0, -18.4], [23.4, -17.8], [18.4, -16.4]], '#e6fbff', m.edge, 0.48);
  ctx.restore();

  poly(ctx, [[-0.2, -17.6], [3.8, -17.4], [3.4, -13.2], [1.7, -11.0], [-0.4, -13.4]], uniLit, m.goldLit, 0.85);
  poly(ctx, [[0.6, -16.6], [3.0, -16.5], [2.7, -13.6], [1.7, -12.0], [0.4, -13.8]], pal.mid);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   2. 石巨人（stone-giant · E5 · 520 金 · 520血 / 13甲 / 4魔抗 / 2速）
   移动山岳级远古花岗岩泰坦（显著厚重于 3 代土元素）：
   叠层巨岩肩峰与青金地脉符文裂隙 + 苍苔岩冠 + 阵营巨石腰带 + 碎山巨岩双臂与符文巨碑
   ========================================================================= */
function paintStoneGiant(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const rockLit = opts.dim ? '#aaa69e' : '#a8a298';
  const rockMid = opts.dim ? '#837f78' : '#7a756e';
  const rockDark = opts.dim ? '#595651' : '#4d4a46';
  const runeGlow = opts.dim ? '#96bcc4' : '#56e8ff';
  const mossCol = opts.dim ? '#6c7c68' : '#4c7d48';
  const f = opts.pose?.joints?.front;
  const slam = f ? f.strike * 1.12 - f.load * 0.56 : 0;
  const step = opts.march ? Math.sin(opts.march.front.phase) * opts.march.front.weight : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 1.4, 12.8, 4.8, 0.38);

  // 1. 巍峨山柱巨岩双腿（实心粗厚，稳如山岳）
  ctx.save();
  ctx.translate(-4.4, -10.8);
  ctx.rotate(step * 0.2);
  ctx.translate(4.4, 10.8);
  poly(ctx, [[-6.8, -10.8], [-1.4, -10.8], [-2.2, 1.0], [-7.8, 1.0]], rockDark, m.edge, 0.66);
  poly(ctx, [[-6.4, -10.4], [-3.8, -10.4], [-4.4, 0.8], [-7.4, 0.8]], rockMid);
  ctx.restore();
  ctx.save();
  ctx.translate(4.4, -10.7);
  ctx.rotate(-step * 0.2);
  ctx.translate(-4.4, 10.7);
  poly(ctx, [[1.4, -10.8], [6.8, -10.6], [7.8, 1.2], [2.2, 1.2]], rockMid, m.edge, 0.66);
  poly(ctx, [[1.8, -10.4], [4.6, -10.3], [5.2, 1.0], [2.4, 1.0]], rockLit);
  ctx.restore();

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.09);

  // 2. 宏伟块垒山岩巨躯 + 阵营战带腰布 + 发光青蓝地脉符文裂纹
  poly(ctx, [[-7.0, -11.8], [7.0, -11.6], [7.4, -7.2], [-7.2, -7.4]], pal.mid, m.goldLit, 0.62);
  poly(ctx, [[-6.6, -11.6], [0.2, -11.5], [0.0, -7.4], [-6.8, -7.5]], pal.lit);

  poly(ctx, [
    [-8.2, -21.8], [-4.2, -23.6], [4.4, -23.4], [8.2, -21.2],
    [6.8, -10.8], [-7.0, -11.0],
  ], rockMid, m.edge, 0.72);
  poly(ctx, [
    [-7.8, -21.5], [-4.0, -23.2], [0.6, -23.1], [0.2, -11.0], [-6.6, -11.1],
  ], rockLit);
  // 发光远古地脉符文裂纹与胸核（非人脸，纯岩石符文能量！）
  strokeSeg(ctx, -4.6, -19.8, -1.6, -16.0, runeGlow, 0.95);
  strokeSeg(ctx, 4.4, -19.4, 1.6, -16.0, runeGlow, 0.95);
  strokeSeg(ctx, 0.0, -16.0, 0.0, -12.0, runeGlow, 1.05);
  poly(ctx, [[0.0, -18.2], [2.2, -15.8], [0.0, -13.4], [-2.2, -15.8]], runeGlow, m.edge, 0.45);
  magicGlow(ctx, opts, 0.0, -15.8, 3.8, runeGlow, 0.6);

  // 3. 阶梯状拔起双肩山峰巨岩 + 苍翠古苔
  poly(ctx, [[-10.4, -21.8], [-6.8, -26.4], [-3.0, -23.2], [-4.4, -18.6], [-9.8, -19.2]], rockLit, m.edge, 0.64);
  poly(ctx, [[3.0, -23.2], [6.8, -26.2], [10.4, -21.6], [9.6, -19.0], [4.4, -18.6]], rockMid, m.edge, 0.64);
  poly(ctx, [[-8.6, -23.6], [-6.6, -26.0], [-4.4, -23.8]], mossCol);
  poly(ctx, [[4.6, -23.6], [6.6, -25.8], [8.6, -23.4]], mossCol);

  // 4. 嵌入巨肩的方正石碑泰坦头颅 + 沉稳双琥珀眼缝
  poly(ctx, [[-3.2, -25.8], [3.2, -25.8], [3.6, -20.8], [-3.6, -20.8]], rockDark, m.edge, 0.62);
  poly(ctx, [[-2.8, -25.4], [0.2, -25.4], [0.1, -21.0], [-3.2, -21.0]], rockMid);
  ctx.fillStyle = runeGlow;
  ctx.fillRect(-2.0, -23.4, 1.4, 0.78);
  ctx.fillRect(0.8, -23.4, 1.4, 0.78);

  // 5. 极其粗壮的碎山巨岩双臂（左臂紧攥崩山巨拳 + 右臂抡起铭文巨石柱锤）
  ctx.save();
  ctx.translate(-8.6, -19.2);
  ctx.rotate(-slam * 0.55);
  ctx.translate(8.6, 19.2);
  poly(ctx, [[-10.2, -19.6], [-7.2, -19.2], [-8.8, -10.8], [-12.2, -11.6]], rockLit, m.edge, 0.62);
  poly(ctx, [[-12.8, -12.4], [-8.4, -11.8], [-8.8, -7.2], [-13.0, -7.8]], rockMid, m.edge, 0.62);
  ctx.restore();

  ctx.save();
  ctx.translate(8.6, -19.0);
  ctx.rotate(slam);
  ctx.translate(-8.6, 19.0);
  poly(ctx, [[7.0, -19.2], [10.0, -18.8], [12.2, -10.6], [8.8, -9.8]], rockMid, m.edge, 0.62);
  poly(ctx, [[8.4, -11.8], [13.2, -11.2], [13.8, -6.4], [9.0, -7.0]], rockLit, m.edge, 0.64);
  strokeSeg(ctx, 10.6, -10.6, 11.4, -7.4, runeGlow, 0.85);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   3. 骷髅飞龙（bone-dragon · E5 · 430 金 · 空 · 攻城大师）
   亡灵白骨巨龙（严格四足 + 对称拱起微折骨翼！）：
   幽绿冥火胸骨肋笼 + 象牙骨节长尾 + 狰狞龙颅骨 + 对称残破幽幕双骨翼
   ========================================================================= */
function drawBoneDragonWing(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, m: FantasyEra2Mat, near: boolean, w: WingKinematics): void {
  const ox = near ? -2.2 : 0.6;
  const oy = near ? -12.2 : -14.2;
  const ex = near ? -8.6 : -4.4;
  const ey = near ? -21.8 : -24.2;
  const wx = near ? -4.2 : 0.4;
  const wy = near ? -30.0 : -32.2;
  const tx = near ? -22.2 : -16.8;
  const ty = near ? -24.6 : -28.0;
  const p = (x: number, y: number): [number, number] => sideWingPt(ox, oy, x, y, w, 25, near ? 1.0 : 0.86);

  const po = p(ox, oy);
  const pe = p(ex, ey);
  const pw = p(wx, wy);
  const pt = p(tx, ty);
  const pf1 = p(tx + 4.4, ty + 6.4);
  const pf2 = p(tx + 10.2, ty + 10.4);

  // 残破幽紫半透明翼膜碎片（随三段关节真实展折与鼓风）
  ctx.beginPath();
  ctx.moveTo(po[0], po[1]);
  ctx.lineTo(pe[0], pe[1]);
  ctx.lineTo(pw[0], pw[1]);
  ctx.quadraticCurveTo(...p((wx + tx) * 0.5, wy - 0.8), pt[0], pt[1]);
  ctx.lineTo(pf1[0], pf1[1]);
  ctx.lineTo(...p(tx + 6.8, ty + 4.2));
  ctx.lineTo(pf2[0], pf2[1]);
  ctx.lineTo(...p(tx + 12.6, ty + 7.2));
  ctx.lineTo(...p(ox - 2.4, oy + 1.0));
  ctx.closePath();
  ctx.fillStyle = near ? 'rgba(92, 68, 128, 0.56)' : 'rgba(58, 42, 86, 0.48)';
  ctx.fill();
  ctx.strokeStyle = m.edgeSoft;
  ctx.lineWidth = 0.45;
  ctx.stroke();

  // 粗壮白骨翼骨框架（肩->肘->腕->三根辐射骨指）
  const boneCol = near ? m.boneLit : m.boneMid;
  strokeSeg(ctx, po[0], po[1], pe[0], pe[1], m.edge, 2.2);
  strokeSeg(ctx, po[0], po[1], pe[0], pe[1], boneCol, 1.3);
  strokeSeg(ctx, pe[0], pe[1], pw[0], pw[1], m.edge, 2.0);
  strokeSeg(ctx, pe[0], pe[1], pw[0], pw[1], boneCol, 1.2);
  strokeSeg(ctx, pw[0], pw[1], pt[0], pt[1], m.edge, 1.7);
  strokeSeg(ctx, pw[0], pw[1], pt[0], pt[1], boneCol, 0.95);
  strokeSeg(ctx, pw[0], pw[1], pf1[0], pf1[1], boneCol, 0.78);
  strokeSeg(ctx, pw[0], pw[1], pf2[0], pf2[1], boneCol, 0.75);
  // 阵营破损挂布饰
  if (near) {
    poly(ctx, [p(wx - 1.2, wy + 1.0), p(wx - 4.6, wy + 5.0), p(wx - 2.2, wy + 5.6), p(wx + 0.4, wy + 1.8)], pal.lit);
    if (w.gust > 0.08) {
      drawWingGust(ctx, pf1[0] + 4.2, pf1[1] + 2.6, 7.6, 2.4, w.gust, 'rgba(128, 248, 214, 0.75)', -0.16);
    }
  }
}

function paintBoneDragon(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const soul = opts.dim ? '#96bab4' : '#58f7d0';
  const f = opts.pose?.joints?.front;
  const w = wingStroke(opts, 2.7, 0.6, 1.15);
  ctx.save();
  ctx.scale(opts.facing, 1);

  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.8, sy, 12.6 * w.shadowScale, 4.2 * w.shadowScale, opts.airborne ? 0.22 : 0.34);

  ctx.save();
  ctx.translate(f ? (f.strike - f.load) * 3.2 : 0, w.lift);
  ctx.rotate((f ? (f.strike - f.load) * 0.14 : 0) + w.pitch);

  // 1. 远侧骨翼（三段关节同步强力振翅）
  drawBoneDragonWing(ctx, pal, m, false, w);

  // 2. 骨节尖刺长龙尾
  ctx.save();
  ctx.translate(-8.8, -8.8);
  ctx.rotate(Math.sin(w.ph - 1.0) * 0.09);
  ctx.translate(8.8, 8.8);
  ctx.beginPath();
  ctx.moveTo(-8.8, -8.8);
  ctx.quadraticCurveTo(-16.6, -7.2, -19.2, -11.4);
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.strokeStyle = m.boneMid;
  ctx.lineWidth = 1.35;
  ctx.stroke();
  poly(ctx, [[-18.6, -11.0], [-21.6, -12.6], [-19.4, -9.4]], m.boneLit, m.edge, 0.42);
  ctx.restore();

  // 3. 远侧前后两只骨爪龙肢
  strokeSeg(ctx, -6.2, -6.4, -9.2, -1.6, m.boneMid, 1.5);
  strokeSeg(ctx, 4.8, -6.6, 8.6, -2.0, m.boneMid, 1.5);

  // 4. 幽绿冥火燃烧的巨型龙骨胸肋笼 + 阵营破损背旗鞍布
  ctx.beginPath();
  ctx.ellipse(0.0, -9.6, 5.4, 3.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = opts.dim ? 'rgba(130, 175, 165, 0.35)' : 'rgba(88, 247, 208, 0.48)';
  ctx.fill();
  magicGlow(ctx, opts, 0.0, -9.6, 5.8, soul, 0.9);
  // 脊柱与弧形白骨肋排
  strokeSeg(ctx, -9.0, -9.2, 8.8, -10.8, m.edge, 2.8);
  strokeSeg(ctx, -9.0, -9.2, 8.8, -10.8, m.boneLit, 1.75);
  for (const rx of [-4.6, -1.8, 1.0, 3.8]) {
    ctx.beginPath();
    ctx.moveTo(rx, -10.4);
    ctx.quadraticCurveTo(rx - 1.2, -5.8, rx + 1.4, -6.0);
    ctx.strokeStyle = m.boneLit;
    ctx.lineWidth = 1.15;
    ctx.stroke();
  }
  poly(ctx, [[-5.0, -11.4], [2.4, -11.4], [1.4, -8.2], [-4.8, -8.4]], pal.mid, m.edge, 0.44);

  // 5. 近侧前后两只骨爪龙肢（清晰四足！）
  strokeSeg(ctx, -4.6, -6.2, -6.4, -0.4, m.edge, 2.2);
  strokeSeg(ctx, -4.6, -6.2, -6.4, -0.4, m.boneLit, 1.3);
  strokeSeg(ctx, 5.8, -6.6, 9.6, -1.2, m.edge, 2.2);
  strokeSeg(ctx, 5.8, -6.6, 9.6, -1.2, m.boneLit, 1.3);

  // 6. 弯曲颈椎 + 狰狞双角龙颅骨 + 幽绿冥眸
  ctx.beginPath();
  ctx.moveTo(7.4, -10.6);
  ctx.quadraticCurveTo(10.6, -15.6, 12.6, -17.6);
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.strokeStyle = m.boneLit;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // 龙颅骨与利齿下颌
  poly(ctx, [[10.8, -19.2], [14.8, -18.8], [18.8, -15.6], [17.4, -14.2], [12.4, -15.4]], m.boneLit, m.edge, 0.52);
  poly(ctx, [[12.6, -15.2], [17.4, -13.2], [16.2, -12.4], [12.0, -14.0]], m.boneMid, m.edge, 0.44);
  // 双后掠龙骨角
  poly(ctx, [[11.4, -19.0], [7.8, -22.8], [13.2, -19.0]], m.boneLit, m.edge, 0.42);
  poly(ctx, [[13.2, -19.0], [10.4, -22.2], [14.6, -18.8]], m.boneMid, m.edge, 0.4);
  ctx.fillStyle = soul;
  ctx.fillRect(13.8, -17.6, 1.25, 0.85);

  // 7. 近侧骨翼（与远翼同向同步爆发下拍）
  drawBoneDragonWing(ctx, pal, m, true, w);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   4. 恶魔（demon · E5 · 400 金 · 空 / 火魔 / 亡语爆炸 / 召唤小恶魔）
   深渊魔神：左右对称熔岩黑曜大蝠翼 + 弯曲羊角黑甲肌肉魔躯 + 熔火大剑与烈焰魔球
   ========================================================================= */
function drawDemonWing(ctx: CanvasRenderingContext2D, m: FantasyEra2Mat, side: -1 | 1, w: WingKinematics): void {
  const s = side === -1 ? 1.0 : 0.93;
  const ox = side * 2.4;
  const oy = -15.6;
  const wx = side * 6.0 * s;
  const wy = -29.2;
  const tx = side * 19.0 * s;
  const ty = -23.6;
  const p = (x: number, y: number): [number, number] => frontWingPt(ox, oy, x, y, side, w, 20, 1.05);

  ctx.beginPath();
  ctx.moveTo(...p(ox, oy));
  ctx.lineTo(...p(side * 6.8 * s, -22.2));
  ctx.lineTo(...p(wx, wy));
  ctx.quadraticCurveTo(...p((wx + tx) * 0.5, wy - 0.8), ...p(tx, ty));
  ctx.quadraticCurveTo(...p(tx - side * 3.2 * s, ty + 4.4), ...p(tx - side * 3.0 * s, ty + 7.4));
  ctx.quadraticCurveTo(...p(tx - side * 7.2 * s, ty + 7.0), ...p(tx - side * 7.8 * s, ty + 10.2));
  ctx.quadraticCurveTo(...p(ox + side * 2.8 * s, oy - 0.2), ...p(ox + side * 0.4, oy + 1.4));
  ctx.closePath();
  ctx.fillStyle = side === -1 ? '#571e22' : '#3a1216';
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.54;
  ctx.stroke();
  const pw = p(wx, wy);
  const pt1 = p(tx - side * 0.4, ty + 0.4);
  const pt2 = p(tx - side * 3.2 * s, ty + 7.0);
  strokeSeg(ctx, pw[0], pw[1], pt1[0], pt1[1], '#ff7324', 0.85);
  strokeSeg(ctx, pw[0], pw[1], pt2[0], pt2[1], '#1e161a', 0.65);
}

function paintDemon(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const demLit = opts.dim ? '#9e7c78' : '#b8352c';
  const demMid = opts.dim ? '#7a5f5c' : '#85201c';
  const demDark = opts.dim ? '#52403e' : '#4a1212';
  const lava = opts.dim ? '#d8bd8c' : '#ffaa2b';
  const f = opts.pose?.joints?.front;
  const w = wingStroke(opts, 3.1, 1.1, 1.1);
  const slash = f ? f.strike * 1.14 - f.load * 0.52 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 1.0, sy, 11.2 * w.shadowScale, 3.8 * w.shadowScale, opts.airborne ? 0.24 : 0.36);

  ctx.save();
  ctx.translate(f ? (f.strike - f.load) * 2.8 : 0, w.lift);
  ctx.rotate((f ? (f.strike - f.load) * 0.12 : 0) + w.pitch * 0.75);

  // 1. 背后左右对称展开的巨型深渊蝠翼（三段关节强力拍打 + 熔火气浪）
  drawDemonWing(ctx, m, 1, w);
  drawDemonWing(ctx, m, -1, w);
  if (w.gust > 0.1) drawWingGust(ctx, 0, -10.8, 12.6, 2.8, w.gust, 'rgba(255, 134, 62, 0.78)');

  // 2. 倒刺魔尾 + 强壮蹄爪恶魔腿
  ctx.beginPath();
  ctx.moveTo(-3.2, -9.4);
  ctx.quadraticCurveTo(-9.6, -7.2, -11.4, -11.4);
  ctx.strokeStyle = demDark;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  poly(ctx, [[-11.2, -11.2], [-13.4, -12.6], [-11.4, -13.2]], demLit);

  poly(ctx, [[-3.8, -10.2], [-1.0, -10.2], [-2.8, -3.2], [-4.8, -3.6]], demDark, m.edge, 0.54);
  poly(ctx, [[1.0, -10.2], [3.8, -10.0], [4.6, -3.0], [2.4, -3.0]], demMid, m.edge, 0.54);

  // 3. 阵营尖刺铁战裙 + 倒三角恶魔筋肉巨躯 + 黑曜尖刺双肩铠
  poly(ctx, [[-4.4, -11.0], [4.4, -10.8], [5.0, -6.4], [-4.8, -6.6]], pal.mid, m.ironDark, 0.58);
  poly(ctx, [[-4.8, -18.8], [4.8, -18.4], [4.0, -10.2], [-4.2, -10.4]], demMid, m.edge, 0.62);
  poly(ctx, [[-4.4, -18.6], [0.4, -18.5], [0.2, -10.4], [-4.0, -10.5]], demLit);
  // 胸口熔岩裂纹
  poly(ctx, [[0.0, -16.8], [1.6, -14.4], [0.0, -12.2], [-1.6, -14.4]], lava);
  magicGlow(ctx, opts, 0.0, -14.4, 2.8, lava, 0.4);
  poly(ctx, [[-6.0, -19.2], [-2.0, -19.4], [-2.2, -16.2], [-5.8, -16.4]], m.ironDark, m.edge, 0.52);
  poly(ctx, [[2.0, -19.2], [6.0, -18.8], [5.8, -16.0], [2.0, -16.2]], m.ironDark, m.edge, 0.52);

  // 4. 粗颈 + 霸气外弯羊角恶魔头颅 + 炽金怒目
  const hx = 0.2;
  const hy = -20.8;
  poly(ctx, [[hx - 1.5, -19.4], [hx + 1.5, -19.4], [hx + 1.6, -17.8], [hx - 1.6, -17.8]], demDark);
  poly(ctx, [[hx - 2.1, hy - 1.8], [hx + 2.1, hy - 1.8], [hx + 2.4, hy + 0.8], [hx + 1.2, hy + 2.2], [hx - 1.2, hy + 2.2], [hx - 2.2, hy + 0.8]], demLit, m.edge, 0.54);
  // 对称大幅外弯黑羊角
  ctx.beginPath();
  ctx.moveTo(hx - 1.8, hy - 1.4);
  ctx.quadraticCurveTo(hx - 5.8, hy - 3.6, hx - 5.2, hy - 6.8);
  ctx.quadraticCurveTo(hx - 3.6, hy - 4.0, hx - 1.0, hy - 2.0);
  ctx.closePath();
  ctx.fillStyle = m.ironDark;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(hx + 1.8, hy - 1.4);
  ctx.quadraticCurveTo(hx + 5.8, hy - 3.6, hx + 5.2, hy - 6.8);
  ctx.quadraticCurveTo(hx + 3.6, hy - 4.0, hx + 1.0, hy - 2.0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = lava;
  ctx.fillRect(hx - 1.2, hy - 0.5, 0.9, 0.65);
  ctx.fillRect(hx + 0.4, hy - 0.5, 0.9, 0.65);

  // 5. 右臂挥舞熔火锯齿大剑 + 左臂托起炽焰狱火球
  ctx.save();
  ctx.translate(4.4, -16.8);
  ctx.rotate(slash);
  ctx.translate(-4.4, 16.8);
  poly(ctx, [[3.4, -17.4], [5.2, -17.0], [7.8, -13.4], [6.2, -12.2]], demLit, m.edge, 0.5);
  strokeSeg(ctx, 5.8, -11.4, 7.6, -13.8, m.ironDark, 1.5);
  poly(ctx, [[6.8, -13.8], [13.8, -26.8], [15.4, -24.4], [8.6, -12.6]], m.ironDark, lava, 0.72);
  strokeSeg(ctx, 8.2, -14.2, 14.0, -25.0, '#fff29c', 0.68);
  ctx.restore();

  poly(ctx, [[-5.4, -17.4], [-3.6, -17.0], [-6.8, -13.0], [-8.4, -14.2]], demDark, m.edge, 0.5);
  ctx.beginPath();
  ctx.arc(-8.6, -15.4, 3.0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 118, 32, 0.36)';
  ctx.fill();
  magicGlow(ctx, opts, -8.6, -15.4, 3.8, lava, 1.8);
  ctx.beginPath();
  ctx.arc(-8.6, -15.4, 1.55, 0, Math.PI * 2);
  ctx.fillStyle = lava;
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   5. 精灵女王（elf-queen · E5 英雄 · 560 金 · 射程 6 / 林海）
   高贵林海精灵女皇：脚下绽放林叶法阵 + 翠金皇袍长披风 + 鹿角金星女皇冠 + 璀璨星光精灵大弓
   ========================================================================= */
function paintElfQueen(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const starCol = opts.dim ? '#b6d6c6' : '#8cffd2';
  const f = opts.pose?.joints?.front;
  const pull = f ? f.pull * 3.0 - f.release * 1.4 : 0;
  const aim = f ? f.aim * 0.12 - f.kick * 0.14 : 0;
  const fl = opts.idle?.wind ?? 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.2, 0.8, 7.6, 2.7);

  // 脚下林海翠绿脉动双光环（点题「林海」英雄技！）
  const eqPh = opts.idle ? opts.idle.wheel * 2.2 : 0;
  const eqPulse = opts.idle ? Math.sin(eqPh) * 0.45 : 0;
  ctx.beginPath();
  ctx.ellipse(0.4, 0.8, 8.8 + eqPulse, 2.9 + eqPulse * 0.33, 0, 0, Math.PI * 2);
  ctx.strokeStyle = opts.dim ? 'rgba(130, 175, 140, 0.45)' : 'rgba(102, 232, 152, 0.72)';
  ctx.lineWidth = 0.95;
  ctx.stroke();
  if (!opts.dim) {
    ctx.beginPath();
    ctx.ellipse(0.4, 0.8, 6.2 - eqPulse * 0.5, 2.0, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(202, 255, 214, 0.42)';
    ctx.lineWidth = 0.55;
    ctx.stroke();
  }

  ctx.save();
  breathe(ctx, opts.idle);
  if (opts.march) ctx.rotate(Math.sin(opts.march.front.phase) * 0.05 * opts.march.front.weight);

  // 宽大飘逸鎏金滚边阵营女皇长披风
  ctx.save();
  ctx.translate(-3.6, -17.6);
  ctx.rotate(fl * 0.12);
  ctx.translate(3.6, 17.6);
  poly(ctx, [[-3.6, -17.6], [-9.2, -10.4], [-7.8, -0.8], [-1.2, -4.4], [1.8, -17.0]], pal.mid, m.goldLit, 0.56);
  poly(ctx, [[-3.4, -17.4], [-8.0, -10.4], [-6.8, -2.6], [-2.2, -5.6]], pal.lit);
  ctx.restore();

  // 修长翡翠银金女皇长裙礼服（优雅拖地）
  poly(ctx, [[-3.2, -17.4], [3.0, -17.2], [4.6, -0.2], [-4.6, -0.2]], m.greenMid, m.goldLit, 0.56);
  poly(ctx, [[-3.0, -17.2], [0.2, -17.1], [0.0, -0.4], [-4.2, -0.4]], m.greenLit);
  poly(ctx, [[-1.4, -17.0], [1.4, -17.0], [2.0, -0.4], [-2.0, -0.4]], m.clothLit, m.goldLit, 0.44);
  poly(ctx, [[-3.4, -11.4], [3.2, -11.2], [3.2, -10.2], [-3.4, -10.4]], m.goldLit);

  // 纤细脖颈 + 绝美金发尖耳女皇头颅 + 对称白金鹿枝翡翠王冠
  const hx = 0.2;
  const hy = -19.8;
  poly(ctx, [[hx - 0.7, -18.4], [hx + 0.7, -18.4], [hx + 0.8, -17.0], [hx - 0.8, -17.0]], m.skinShade);
  poly(ctx, [
    [hx - 1.5, hy - 1.4], [hx + 1.5, hy - 1.4], [hx + 1.6, hy + 0.4],
    [hx + 0.7, hy + 1.8], [hx - 0.7, hy + 1.8], [hx - 1.6, hy + 0.4],
  ], m.skinLit, m.edge, 0.48);
  // 瀑布长金发 + 精灵尖耳
  poly(ctx, [[hx - 2.2, hy - 1.2], [hx - 1.6, hy - 3.2], [hx + 1.4, hy - 3.0], [hx + 1.8, hy - 1.2], [hx - 1.0, hy - 1.2], [hx - 3.6, hy + 4.4], [hx - 4.6, hy + 1.6]], m.goldLit, m.edgeSoft, 0.42);
  poly(ctx, [[hx - 1.4, hy - 0.2], [hx - 3.6, hy - 1.1], [hx - 2.4, hy + 0.4]], m.skinLit);
  // 华丽鎏金鹿角星光王冠
  strokeSeg(ctx, hx - 1.2, hy - 2.6, hx - 4.0, hy - 6.4, m.goldLit, 1.0);
  strokeSeg(ctx, hx - 2.6, hy - 4.6, hx - 1.4, hy - 6.2, m.goldLit, 0.75);
  strokeSeg(ctx, hx + 1.2, hy - 2.6, hx + 4.0, hy - 6.4, m.goldLit, 1.0);
  strokeSeg(ctx, hx + 2.6, hy - 4.6, hx + 1.4, hy - 6.2, m.goldLit, 0.75);
  ctx.beginPath();
  ctx.arc(hx, hy - 3.6, 1.05, 0, Math.PI * 2);
  ctx.fillStyle = starCol;
  ctx.fill();
  magicGlow(ctx, opts, hx, hy - 3.6, 2.2, starCol, 0.7);

  // 宏伟银金星光精灵大弓（射程 6 标志！）+ 双臂优雅满弓拉弦
  const bx = 6.8;
  const by = -15.4;
  ctx.save();
  ctx.translate(2.4, -15.8);
  ctx.rotate(aim);
  ctx.translate(-2.4, 15.8);
  ctx.beginPath();
  ctx.moveTo(bx - 2.2, by - 10.2);
  ctx.quadraticCurveTo(bx + 4.6 - pull * 0.22, by, bx - 2.2, by + 10.2);
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 2.3;
  ctx.stroke();
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 1.25;
  ctx.stroke();
  const nockX = bx - 3.8 - pull;
  strokeSeg(ctx, bx - 2.1, by - 9.8, nockX, by, starCol, 0.55);
  strokeSeg(ctx, bx - 2.1, by + 9.8, nockX, by, starCol, 0.55);
  // 璀璨星光穿隙长箭
  if (!f?.empty) {
    strokeSeg(ctx, nockX, by, bx + 7.2 - pull * 0.7, by - 0.4, m.edge, 1.35);
    strokeSeg(ctx, nockX, by, bx + 7.2 - pull * 0.7, by - 0.4, starCol, 0.8);
    poly(ctx, [[bx + 6.4 - pull * 0.7, by - 1.4], [bx + 9.6 - pull * 0.7, by - 0.4], [bx + 6.4 - pull * 0.7, by + 0.6]], '#eafff6', m.edge, 0.42);
  }
  // 左右双臂张弓
  poly(ctx, [[-2.6, -16.4], [-1.2, -16.2], [nockX + 0.2, by + 0.5], [nockX - 0.4, by - 0.6]], m.greenMid, m.edge, 0.44);
  poly(ctx, [[1.6, -16.4], [3.0, -16.0], [bx + 0.8, by + 0.5], [bx - 0.2, by - 0.5]], m.greenLit, m.edge, 0.44);
  ctx.restore();

  // 英雄专属常驻林海星叶微尘（轻盈环绕升腾）
  if (opts.idle && !opts.dim) {
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const cyc = (opts.idle.smoke * 0.9 + i / 3) % 1;
      const ang = eqPh * 0.7 + i * 2.1;
      const lx = Math.cos(ang) * (6.2 + i * 0.9);
      const ly = -5.5 - cyc * 18.5;
      ctx.globalAlpha = Math.sin(cyc * Math.PI) * 0.78;
      ctx.fillStyle = i === 1 ? '#e8ffbe' : '#7cf5aa';
      ctx.beginPath();
      ctx.ellipse(lx, ly, 1.2, 0.65, ang, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   6. 至尊法师（archmage · E5 英雄 · 640 金 · 36魔攻/溅射2/10甲/14魔抗/转属性）
   凌空悬浮星界大宗师：双层发光奥术法阵 + 紫金高领至尊皇袍 + 3D 环绕四系元素晶球（转属性平滑轮转）+ 星辰太阳圣杖
   ========================================================================= */
function paintArchmage(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const nowMs = typeof performance !== 'undefined' ? performance.now() : 0;
  const orbit = archmageOrbitState(opts.unit as Unit | undefined, nowMs);
  const activeVis = ELEMENT_VISUALS[orbit.active];
  const dimHex = (hex: string, muted: string): string => (opts.dim ? muted : hex);
  const activeCore = dimHex(activeVis.core, '#9db4c4');
  const activeGlow = dimHex(activeVis.glow, '#c8d6e0');
  const activeRim = dimHex(activeVis.rim, '#e6eef2');

  const f = opts.pose?.joints?.front;
  const ph = flapPhase(opts, 3.2, 0.5);
  const hover = Math.sin(ph) * 1.35;
  const cast = f ? f.aim * 0.2 + f.release * 0.26 - f.load * 0.12 : 0;

  // 计算四系晶球在 3D 椭圆轨道上的实时空间位置（当前激活属性旋至正前主位并放大辉映）
  const rx = 10.6 + orbit.switching * 1.4;
  const ry = 4.6;
  const orbCenterY = -20.6;
  const mutedMap: Record<typeof ARCHMAGE_CYCLE[number], string> = {
    fire: '#c79878',
    water: '#a6c4d4',
    nature: '#8cb38f',
    dark: '#9a8ca8',
  };
  const orbs = ARCHMAGE_CYCLE.map((el, i) => {
    const angle = Math.PI * 0.5 + (i - orbit.orbitIndex) * (Math.PI * 0.5);
    const depth = Math.sin(angle); // +1 正前主位，-1 正后方
    const ox = Math.cos(angle) * rx;
    const oy = orbCenterY + depth * ry + Math.sin(ph + i * 1.55) * 0.9;
    const vis = ELEMENT_VISUALS[el];
    const isFront = depth > 0.65;
    const scale = 0.82 + (depth + 1) * 0.30 + (isFront ? orbit.switching * 0.22 : 0);
    return {
      el,
      i,
      ox,
      oy,
      depth,
      scale,
      isFront,
      core: dimHex(vis.core, mutedMap[el]),
      glow: dimHex(vis.glow, mutedMap[el]),
      rim: dimHex(vis.rim, '#eef2f5'),
    };
  });

  const paintOrb = (o: (typeof orbs)[number]): void => {
    const r = 2.05 * o.scale;
    const glowR = (o.isFront ? 4.4 : 2.6) * o.scale;
    magicGlow(ctx, opts, o.ox, o.oy, glowR, o.core, o.i + 0.4);
    // 激活态正前主球外加金色星芒轨道环，一眼辨认当前主导元素
    if (o.isFront && !opts.dim) {
      ctx.save();
      ctx.strokeStyle = o.rim;
      ctx.globalAlpha = 0.72 + orbit.switching * 0.28;
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.arc(o.ox, o.oy, r + 1.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    // 晶球主体（菱形星晶 + 内核高光）
    poly(
      ctx,
      [
        [o.ox, o.oy - r * 1.18],
        [o.ox + r * 0.86, o.oy],
        [o.ox, o.oy + r * 1.18],
        [o.ox - r * 0.86, o.oy],
      ],
      o.core,
      o.rim,
      o.isFront ? 0.62 : 0.42,
    );
    ctx.beginPath();
    ctx.arc(o.ox, o.oy - r * 0.12, r * 0.36, 0, Math.PI * 2);
    ctx.fillStyle = o.rim;
    ctx.fill();
  };

  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 0.8, 1.4, 9.6, 3.3, 0.28);

  // 脚下双层同心奥术悬浮法阵（随当前激活属性实时染色，切换瞬间扩张脉动！）
  const ringPulse = orbit.switching * 1.6;
  ctx.beginPath();
  ctx.ellipse(0.4, 1.0, 10.6 + ringPulse, 3.5 + ringPulse * 0.34, 0, 0, Math.PI * 2);
  ctx.strokeStyle = activeCore;
  ctx.lineWidth = 1.0 + orbit.switching * 0.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0.4, 1.0, 6.8 + ringPulse * 0.5, 2.2 + ringPulse * 0.16, 0, 0, Math.PI * 2);
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 0.72;
  ctx.stroke();

  ctx.save();
  ctx.translate(0, hover);

  // 转属性瞬间绘制淡淡的 3D 轨道流光轨迹环（后半弧）
  if (orbit.switching > 0.04 && !opts.dim) {
    ctx.save();
    ctx.globalAlpha = orbit.switching * 0.55;
    ctx.strokeStyle = activeGlow;
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.ellipse(0, orbCenterY, rx, ry, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 后排晶球（depth < 0，位于法师身后的半圈，真实空间遮挡！）
  for (const o of orbs.filter((it) => it.depth < 0).sort((a, b) => a.depth - b.depth)) {
    paintOrb(o);
  }

  // 略微离地悬浮的星蓝鎏金至尊法师大袍
  poly(ctx, [
    [-4.6, -18.4], [4.4, -18.0], [6.8, -1.6], [3.2, -3.4], [0.0, -1.0], [-3.2, -3.4], [-6.8, -1.6],
  ], '#262b5c', m.goldLit, 0.62);
  poly(ctx, [[-4.4, -18.2], [0.4, -18.1], [0.0, -1.4], [-6.2, -2.0]], '#353e82');
  // 中央白金阵营圣带
  poly(ctx, [[-2.0, -18.2], [2.0, -18.2], [2.8, -1.8], [-2.8, -1.8]], pal.mid, m.goldLit, 0.54);
  poly(ctx, [[-1.8, -18.0], [0.0, -18.0], [0.0, -2.0], [-2.5, -2.0]], pal.lit);

  // 宏伟高立鎏金星辰法师披肩领
  poly(ctx, [[-6.8, -20.6], [-2.4, -17.6], [2.4, -17.6], [6.8, -20.6], [6.2, -13.6], [-6.2, -13.8]], pal.mid, m.goldLit, 0.6);

  // 背后金色星辰光环 + 实心脖颈 + 银须大宗师面庞 + 至尊星冠尖法帽
  ctx.beginPath();
  ctx.arc(0.0, -21.0, 5.4, 0, Math.PI * 2);
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 0.85;
  ctx.stroke();
  const hx = 0.0;
  const hy = -20.6;
  drawFaceNeck(ctx, m, hx, hy);
  poly(ctx, [[hx - 1.4, hy + 0.8], [hx + 1.5, hy + 0.8], [hx + 0.9, hy + 4.4], [hx, hy + 5.4], [hx - 0.9, hy + 4.4]], m.clothLit, m.edgeSoft, 0.36);
  // 高耸鎏金星辰尖法帽
  poly(ctx, [[-4.6, hy - 1.2], [4.6, hy - 1.2], [3.0, hy - 2.2], [-3.0, hy - 2.2]], '#262b5c', m.goldLit, 0.5);
  poly(ctx, [[-2.6, hy - 1.8], [0.2, hy - 8.4], [2.6, hy - 1.8]], '#353e82', m.goldLit, 0.54);

  // 右臂握宏伟星环太阳大法杖（杖顶星核同步响应当前属性颜色！）+ 左臂凝聚奥术星芒
  const sx = 6.8;
  ctx.save();
  ctx.translate(4.2, -15.6);
  ctx.rotate(cast);
  ctx.translate(-4.2, 15.6);
  strokeSeg(ctx, sx - 0.6, -0.4, sx + 0.4, -24.2, m.edge, 2.3);
  strokeSeg(ctx, sx - 0.6, -0.4, sx + 0.4, -24.2, m.goldLit, 1.3);
  ctx.save();
  ctx.globalAlpha = 0.36 + orbit.switching * 0.25;
  ctx.beginPath();
  ctx.arc(sx + 0.4, -25.4, 4.6 + orbit.switching * 0.8, 0, Math.PI * 2);
  ctx.fillStyle = activeCore;
  ctx.fill();
  ctx.restore();
  magicGlow(ctx, opts, sx + 0.4, -25.4, 5.4 + orbit.switching * 1.4, activeCore, 0.6);
  ctx.beginPath();
  ctx.ellipse(sx + 0.4, -25.4, 4.4, 1.6, -0.35 + Math.sin(ph) * 0.2 + orbit.switching * 1.2, 0, Math.PI * 2);
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 0.85;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(sx + 0.4, -25.4, 2.0, 0, Math.PI * 2);
  ctx.fillStyle = activeRim;
  ctx.fill();
  poly(ctx, [[3.4, -17.2], [5.0, -16.8], [6.8, -13.6], [5.4, -12.6], [3.2, -15.4]], pal.lit, m.edge, 0.48);
  ctx.restore();

  poly(ctx, [[-5.0, -17.0], [-3.4, -16.8], [-6.4, -14.2], [-7.4, -15.4]], pal.mid, m.edge, 0.48);

  // 转属性瞬间绘制 3D 轨道前半流光弧
  if (orbit.switching > 0.04 && !opts.dim) {
    ctx.save();
    ctx.globalAlpha = orbit.switching * 0.72;
    ctx.strokeStyle = activeRim;
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.ellipse(0, orbCenterY, rx, ry, 0, 0, Math.PI);
    ctx.stroke();
    ctx.restore();
  }

  // 前排晶球（depth >= 0，含旋至正前主位并放大辉映的激活元素球！）
  for (const o of orbs.filter((it) => it.depth >= 0).sort((a, b) => a.depth - b.depth)) {
    paintOrb(o);
  }

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   7. 天使（angel · E5 英雄 · 600 金 · 151 血 · 空 · 治疗光环 / 降临）
   圣洁炽天使英雄：宏大左右对称多层纯白金边羽翼 + 黄金神圣光环 + 白金圣甲 + 炽焰圣剑与日轮盾
   ========================================================================= */
function drawAngelWing(ctx: CanvasRenderingContext2D, m: FantasyEra2Mat, side: -1 | 1, w: WingKinematics): void {
  const s = side === -1 ? 1.0 : 0.94;
  const ox = side * 2.2;
  const oy = -16.0;
  const ax = side * 8.2 * s;
  const ay = -25.6;
  const tx = side * 21.8 * s;
  const ty = -27.2;
  const p = (x: number, y: number): [number, number] => frontWingPt(ox, oy, x, y, side, w, 23, 0.98);
  const splay = w.animated ? w.spread * 1.1 : 0;

  const g0 = p(ox, oy);
  const g1 = p(tx, ty);
  const grad = ctx.createLinearGradient(g0[0], g0[1], g1[0], g1[1]);
  grad.addColorStop(0, '#fff9e6');
  grad.addColorStop(0.55, '#ffffff');
  grad.addColorStop(1, '#dce8f5');

  ctx.beginPath();
  ctx.moveTo(...p(ox, oy));
  ctx.quadraticCurveTo(...p(side * 4.4 * s, -22.6), ...p(ax, ay));
  ctx.quadraticCurveTo(...p(side * 14.8 * s, -28.8 - Math.max(0, splay) * 0.8), ...p(tx, ty));
  // 5 根宽大圣洁飞羽梢（下拍扇形张开，上抬柔顺贴合）
  ctx.lineTo(...p(side * 18.6 * s, -22.4 + splay * 0.4));
  ctx.lineTo(...p(side * 20.0 * s, -21.4 + splay * 0.7));
  ctx.lineTo(...p(side * 15.8 * s, -17.8 + splay * 0.4));
  ctx.lineTo(...p(side * 17.0 * s, -16.8 + splay * 0.6));
  ctx.lineTo(...p(side * 12.0 * s, -13.8 + splay * 0.3));
  ctx.lineTo(...p(side * 12.8 * s, -12.8 + splay * 0.4));
  ctx.lineTo(...p(side * 7.4 * s, -11.2));
  ctx.quadraticCurveTo(...p(ox + side * 2.0 * s, oy + 1.2), ...p(ox, oy + 1.8));
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.5;
  ctx.stroke();

  // 金色翼肩覆羽层
  ctx.beginPath();
  ctx.moveTo(...p(ox, oy - 0.2));
  ctx.quadraticCurveTo(...p(side * 7.6 * s, -23.4), ...p(side * 15.6 * s, -24.6));
  ctx.quadraticCurveTo(...p(side * 9.2 * s, -18.2), ...p(ox, oy + 1.2));
  ctx.closePath();
  ctx.fillStyle = side === -1 ? '#fff4d1' : '#ede2be';
  ctx.fill();
  const ps = p(ox + side * 0.6, oy - 0.8);
  const pa = p(ax, ay + 0.6);
  strokeSeg(ctx, ps[0], ps[1], pa[0], pa[1], m.goldLit, 1.0);
}

function paintAngel(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const fireBlade = opts.dim ? '#e0d0a0' : '#ffdf66';
  const f = opts.pose?.joints?.front;
  const w = wingStroke(opts, 2.9, 0.3, 1.1);
  const slash = f ? f.strike * 1.15 - f.load * 0.5 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.8, sy, 11.4 * w.shadowScale, 3.8 * w.shadowScale, opts.airborne ? 0.22 : 0.34);

  // 圣洁治疗光环地面金圈（轻柔呼吸脉动）
  if (!opts.dim) {
    const auraPulse = opts.idle ? Math.sin(opts.idle.wheel * 2.0) * 0.45 : 0;
    ctx.save();
    ctx.globalAlpha = 0.48;
    ctx.beginPath();
    ctx.ellipse(0.4, sy, 10.4 + auraPulse, 3.4 + auraPulse * 0.32, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffec99';
    ctx.lineWidth = 0.85;
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(f ? (f.strike - f.load) * 2.8 : 0, w.lift);
  ctx.rotate((f ? (f.strike - f.load) * 0.1 : 0) + w.pitch * 0.7);

  // 1. 背后左右严格对称的宏伟纯白炽天使六翼羽展（三段关节扇羽张合 + 圣光气浪）
  drawAngelWing(ctx, m, 1, w);
  drawAngelWing(ctx, m, -1, w);
  if (w.gust > 0.1) drawWingGust(ctx, 0, -11.4, 14.2, 3.0, w.gust, 'rgba(255, 246, 186, 0.85)');

  // 2. 凌空飘垂白金阵营圣带裙与金护腿
  poly(ctx, [[-2.4, -10.8], [-0.4, -10.8], [-1.8, -3.2], [-3.4, -3.6]], m.clothLit, m.goldMid, 0.46);
  poly(ctx, [[0.4, -10.8], [2.4, -10.6], [3.2, -3.0], [1.6, -3.0]], '#ffffff', m.goldMid, 0.46);
  poly(ctx, [[-3.4, -11.6], [3.4, -11.4], [4.4, -5.6], [0.0, -4.0], [-4.4, -5.6]], pal.mid, m.goldLit, 0.54);
  poly(ctx, [[-3.2, -11.4], [0.0, -11.4], [0.0, -4.4], [-4.0, -5.7]], pal.lit);

  // 3. 白金天使圣铠胸甲 + 对称金肩甲
  poly(ctx, [[-3.4, -18.0], [3.4, -17.8], [3.0, -11.0], [-3.2, -11.2]], '#ffffff', m.goldLit, 0.56);
  poly(ctx, [[-1.4, -17.4], [1.4, -17.4], [1.2, -11.4], [-1.4, -11.4]], pal.mid);
  poly(ctx, [[-4.4, -18.2], [-1.6, -18.4], [-1.6, -15.4], [-4.4, -15.6]], m.goldLit, m.edge, 0.46);
  poly(ctx, [[1.6, -18.2], [4.4, -17.8], [4.2, -15.2], [1.6, -15.4]], m.goldMid, m.edge, 0.46);

  // 4. 实心脖颈 + 圣洁金发面庞 + 头顶悬空黄金神圣光环！
  const hx = 0.0;
  const hy = -20.2;
  drawFaceNeck(ctx, m, hx, hy);
  poly(ctx, [[hx - 2.2, hy - 0.6], [hx - 2.0, hy - 2.8], [hx + 0.1, hy - 3.2], [hx + 2.0, hy - 2.6], [hx + 2.0, hy - 0.6]], m.goldLit, m.edgeSoft, 0.4);
  // 悬空金环光晕
  magicGlow(ctx, opts, hx, hy - 4.4, 4.4, '#fff5a8', 0.5);
  ctx.beginPath();
  ctx.ellipse(hx, hy - 4.4, 3.6, 1.15, 0, 0, Math.PI * 2);
  ctx.strokeStyle = '#fff5a8';
  ctx.lineWidth = 1.45;
  ctx.stroke();
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 0.65;
  ctx.stroke();

  // 5. 右臂高举炽焰圣光大剑 + 左臂稳持黄金日轮盾
  ctx.save();
  ctx.translate(3.4, -16.4);
  ctx.rotate(slash);
  ctx.translate(-3.4, 16.4);
  poly(ctx, [[2.4, -16.8], [3.8, -16.4], [6.4, -13.2], [5.0, -12.2]], '#ffffff', m.edge, 0.46);
  strokeSeg(ctx, 4.8, -11.2, 6.2, -13.6, m.goldMid, 1.3);
  strokeSeg(ctx, 3.8, -14.0, 8.2, -12.4, m.goldLit, 1.3);
  poly(ctx, [[5.4, -13.6], [10.4, -27.4], [11.6, -25.4], [6.8, -12.8]], fireBlade, m.goldLit, 0.56);
  strokeSeg(ctx, 6.2, -13.8, 10.6, -25.8, '#ffffff', 0.72);
  ctx.restore();

  poly(ctx, [[-4.2, -16.6], [-2.8, -16.4], [-3.4, -12.6], [-4.8, -12.8]], '#ffffff', m.edge, 0.44);
  ctx.beginPath();
  ctx.ellipse(-4.6, -12.8, 3.4, 4.4, -0.06, 0, Math.PI * 2);
  ctx.fillStyle = pal.mid;
  ctx.fill();
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-4.6, -12.8, 1.4, 0, Math.PI * 2);
  ctx.fillStyle = '#fff5a8';
  ctx.fill();

  // 圣洁炽天使环身上升金羽微尘
  if (opts.idle && !opts.dim) {
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const cyc = (opts.idle.smoke * 0.85 + i * 0.25) % 1;
      const ang = opts.idle.wheel * 1.4 + i * 1.65;
      const mx = Math.cos(ang) * (7.5 + (i % 2) * 3.5);
      const my = -8.0 - cyc * 19.0;
      ctx.globalAlpha = Math.sin(cyc * Math.PI) * 0.82;
      ctx.fillStyle = i % 2 === 0 ? '#fffce0' : '#ffe37a';
      ctx.beginPath();
      ctx.arc(mx, my, 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   8. 圣剑勇者（sword-saint · E6 英雄 · 620 金 · 直线溅射 / 圣剑觉醒）
   时代 6 传说光之勇者：镜银白金觉醒皇甲 + 双翼披风 + 烈日星芒光环 + 巨型辉光圣剑（Excalibur）
   ========================================================================= */
function paintSwordSaint(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const beamLit = opts.dim ? '#e6dfb8' : '#fff8b8';
  const beamMid = opts.dim ? '#c7ba8a' : '#ffcf48';
  const awakened = Number((opts.unit as Unit | undefined)?.custom?.['fantasy-core:magicAtkPlus'] ?? 0) > 0;
  const f = opts.pose?.joints?.front;
  const slash = f ? f.strike * 1.18 - f.load * 0.54 : 0;
  const step = opts.march ? Math.sin(opts.march.front.phase) * opts.march.front.weight : 0;
  const fl = opts.idle?.wind ?? 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 1.0, 9.2, 3.4, 0.34);

  // 脚下金色圣剑觉醒法阵环（觉醒后升级为双层辉煌烈日圣环！）
  const ssPulse = opts.idle ? Math.sin(opts.idle.wheel * 2.4) * (awakened ? 0.6 : 0.3) : 0;
  ctx.beginPath();
  ctx.ellipse(0.6, 0.9, (awakened ? 10.8 : 10.0) + ssPulse, (awakened ? 3.6 : 3.3) + ssPulse * 0.32, 0, 0, Math.PI * 2);
  ctx.strokeStyle = awakened && !opts.dim ? '#fff29c' : beamMid;
  ctx.lineWidth = awakened ? 1.3 : 0.95;
  ctx.stroke();
  if (awakened && !opts.dim) {
    ctx.beginPath();
    ctx.ellipse(0.6, 0.9, 7.2 - ssPulse * 0.4, 2.3, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffcf48';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // 迎风翻飞的双翼阵营勇者大披风
  ctx.save();
  ctx.translate(-4.2, -18.8);
  ctx.rotate(fl * 0.12);
  ctx.translate(4.2, 18.8);
  poly(ctx, [[-4.2, -18.8], [-11.4, -11.4], [-9.2, -1.0], [4.2, -1.8], [4.8, -18.2]], pal.mid, m.goldLit, 0.58);
  poly(ctx, [[-4.0, -18.6], [-9.6, -11.6], [-8.0, -2.4], [-2.2, -3.2]], pal.lit);
  ctx.restore();

  // 镜银白金勇者重甲腿（实心连至腰裙 -11.0）
  ctx.save();
  ctx.translate(-2.0, -11.0);
  ctx.rotate(step * 0.3);
  ctx.translate(2.0, 11.0);
  poly(ctx, [[-3.4, -11.0], [-0.6, -11.0], [-2.0, -0.2], [-4.6, -0.4]], m.steelShade, m.goldMid, 0.54);
  ctx.restore();
  ctx.save();
  ctx.translate(2.0, -10.9);
  ctx.rotate(-step * 0.3);
  ctx.translate(-2.0, 10.9);
  poly(ctx, [[0.6, -11.0], [3.4, -10.8], [4.4, 0.0], [1.6, 0.0]], '#ffffff', m.goldMid, 0.54);
  ctx.restore();

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.12);

  // 觉醒白金战甲与蓝金阵营战裙
  poly(ctx, [[-4.0, -11.6], [3.8, -11.4], [4.6, -5.4], [-4.4, -5.6]], pal.mid, m.goldLit, 0.58);
  poly(ctx, [[-4.0, -18.8], [4.0, -18.4], [3.6, -10.8], [-3.8, -11.0]], '#f5f8fc', m.goldLit, 0.62);
  poly(ctx, [[-1.6, -18.0], [1.6, -17.8], [1.4, -11.2], [-1.6, -11.4]], pal.mid);
  poly(ctx, [[0.0, -16.4], [1.3, -14.6], [0.0, -12.8], [-1.3, -14.6]], beamLit);

  // 对称翼锋白金肩铠
  poly(ctx, [[-6.0, -19.2], [-1.8, -19.0], [-1.8, -15.6], [-5.4, -16.0]], '#ffffff', m.goldLit, 0.54);
  poly(ctx, [[1.8, -19.0], [6.0, -18.6], [5.4, -15.4], [1.8, -15.6]], m.steelLit, m.goldLit, 0.54);

  // 背后金色觉醒圣日星环 + 实心脖颈 + 英气金发金冠勇者首
  ctx.beginPath();
  ctx.arc(0.2, -21.2, awakened ? 6.0 : 5.2, 0, Math.PI * 2);
  ctx.fillStyle = m.lightGlow;
  ctx.fill();
  ctx.strokeStyle = awakened && !opts.dim ? '#fff3a1' : beamMid;
  ctx.lineWidth = awakened ? 1.15 : 0.85;
  ctx.stroke();
  magicGlow(ctx, opts, 0.2, -21.2, awakened ? 7.6 : 5.8, beamMid, 0.4);

  const hx = 0.2;
  const hy = -21.0;
  drawFaceNeck(ctx, m, hx, hy);
  poly(ctx, [
    [hx - 2.4, hy - 0.6], [hx - 2.2, hy - 3.2], [hx + 0.4, hy - 3.8], [hx + 2.4, hy - 2.4], [hx + 1.8, hy - 0.8],
  ], m.goldLit, m.edgeSoft, 0.44);
  poly(ctx, [[hx - 2.2, hy - 1.6], [hx + 2.2, hy - 1.6], [hx + 2.2, hy - 0.9], [hx - 2.2, hy - 0.9]], '#ffffff', m.goldLit, 0.4);

  // 双手蓄势斩出极其震撼的辉光圣剑（左右臂分握剑柄尾与护手下方，干净无交叉重叠！）
  ctx.save();
  ctx.translate(3.4, -15.2);
  ctx.rotate(slash);
  ctx.translate(-3.4, 15.2);
  poly(ctx, [[-4.6, -17.0], [-2.8, -16.6], [2.4, -13.2], [1.4, -12.0]], m.steelLit, m.edge, 0.46);
  // 圣剑金柄与宽阔翼护手
  strokeSeg(ctx, 1.6, -12.6, 6.4, -14.2, m.edge, 2.1);
  strokeSeg(ctx, 1.6, -12.6, 6.4, -14.2, pal.mid, 1.2);
  poly(ctx, [[3.4, -17.2], [5.0, -16.8], [5.8, -14.0], [4.2, -13.4]], '#ffffff', m.edge, 0.46);
  poly(ctx, [[5.6, -17.4], [7.8, -14.2], [5.6, -11.0], [6.6, -14.2]], m.goldLit, m.edge, 0.46);
  // 耀眼光辉大剑刃（觉醒后剑气加宽辉映烈日圣芒！）
  poly(ctx, [[6.8, -15.6], [19.8, -22.2], [22.4, -22.4], [19.0, -18.8], [7.2, -12.8]], beamMid, m.goldLit, 0.54);
  poly(ctx, [[7.2, -14.8], [20.8, -21.8], [18.8, -19.8], [7.4, -13.6]], beamLit);
  magicGlow(ctx, opts, 15.6, -18.8, awakened ? 6.4 : 4.2, beamLit, 1.2);
  if (awakened && !opts.dim) {
    magicGlow(ctx, opts, 11.4, -16.6, 4.6, '#ffdf59', 0.8);
  }
  ctx.restore();

  // 圣剑觉醒环身旋转星芒（未觉醒时 2 颗微光，觉醒后 3 颗炽耀金星）
  if (opts.idle && !opts.dim) {
    const starN = awakened ? 3 : 2;
    ctx.save();
    for (let i = 0; i < starN; i++) {
      const ang = opts.idle.wheel * (awakened ? 2.4 : 1.5) + (i / starN) * Math.PI * 2;
      const sx2 = 0.2 + Math.cos(ang) * (awakened ? 8.2 : 6.6);
      const sy2 = -20.8 + Math.sin(ang) * 3.4;
      ctx.globalAlpha = awakened ? 0.92 : 0.62;
      ctx.fillStyle = i === 0 ? '#ffffff' : '#ffe478';
      ctx.beginPath();
      ctx.arc(sx2, sy2, awakened ? 1.15 : 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   9. 邪龙王（evil-dragon-king · E6 英雄 · 700 金 · 空 · 暗魔30/190血/陨卵）
   终极灭世黑曜皇龙（盘踞凌空昂首咆哮 + 遮天蔽日左右展翼 + 蛇形曲颈尖棘长尾 + 四只凶悍利爪，绝非马匹姿态！）：
   双侧巨型黑曜紫焰撕裂龙翼 + 叠层发光深渊胸甲（阵营色自然融入胸鳞与翼膜）+ 皇冠多角獠牙龙头 + 盘卷棘刺长尾
   ========================================================================= */
function drawEvilDragonWing(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyEra2Mat,
  side: -1 | 1,
  w: WingKinematics,
): void {
  const isLeft = side === -1;
  const ox = isLeft ? -3.4 : 2.6;
  const oy = isLeft ? -16.8 : -17.6;
  const ex = isLeft ? -11.4 : 9.8;
  const ey = isLeft ? -26.8 : -27.4;
  const wx = isLeft ? -18.8 : 16.4;
  const wy = isLeft ? -35.8 : -35.0;
  const tx = isLeft ? -26.4 : 23.0;
  const ty = isLeft ? -24.2 : -23.8;
  const f1x = isLeft ? -23.2 : 20.2;
  const f1y = isLeft ? -14.8 : -15.4;
  const f2x = isLeft ? -16.2 : 14.0;
  const f2y = isLeft ? -11.2 : -11.8;
  const f3x = isLeft ? -9.6 : 8.2;
  const f3y = isLeft ? -10.8 : -11.4;
  const p = (x: number, y: number): [number, number] => frontWingPt(ox, oy, x, y, side, w, 26, 0.96);

  const po = p(ox, oy);
  const pe = p(ex, ey);
  const pw = p(wx, wy);
  const pt = p(tx, ty);
  const pf1 = p(f1x, f1y);
  const pf2 = p(f2x, f2y);
  const pf3 = p(f3x, f3y);

  const grad = ctx.createLinearGradient(po[0], po[1], pt[0], pw[1]);
  grad.addColorStop(0, isLeft ? pal.mid : pal.shade);
  grad.addColorStop(0.42, isLeft ? '#4e1d66' : '#331247');
  grad.addColorStop(1, isLeft ? '#181221' : '#100c17');

  ctx.beginPath();
  ctx.moveTo(po[0], po[1]);
  ctx.lineTo(pe[0], pe[1]);
  ctx.lineTo(pw[0], pw[1]);
  ctx.quadraticCurveTo(...p(isLeft ? -24.0 : 21.0, wy + 3.4), pt[0], pt[1]);
  ctx.quadraticCurveTo(...p(isLeft ? -23.6 : 20.4, ty + 4.8), pf1[0], pf1[1]);
  ctx.quadraticCurveTo(...p(isLeft ? -19.2 : 16.6, f1y + 1.0), pf2[0], pf2[1]);
  ctx.quadraticCurveTo(...p(isLeft ? -12.4 : 10.6, f2y - 1.2), pf3[0], pf3[1]);
  ctx.quadraticCurveTo(...p(ox + side * 2.4, oy + 4.2), ...p(ox, oy + 3.2));
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.65;
  ctx.stroke();

  const boneCol = isLeft ? '#2e2738' : '#1c1824';
  const veinCol = isLeft ? '#d673ff' : '#8e40ba';
  strokeSeg(ctx, po[0], po[1], pe[0], pe[1], boneCol, 2.5);
  strokeSeg(ctx, pe[0], pe[1], pw[0], pw[1], boneCol, 2.2);
  strokeSeg(ctx, pw[0], pw[1], pt[0], pt[1], veinCol, 1.15);
  strokeSeg(ctx, pw[0], pw[1], pf1[0], pf1[1], isLeft ? pal.lit : pal.mid, 0.95);
  strokeSeg(ctx, pw[0], pw[1], pf2[0], pf2[1], veinCol, 0.8);
  strokeSeg(ctx, pe[0], pe[1], pf3[0], pf3[1], boneCol, 0.95);
  poly(ctx, [p(wx - side * 0.8, wy + 0.6), p(wx + side * 1.4, wy - 4.0), p(wx + side * 2.0, wy + 1.4)], m.goldLit, m.edge, 0.45);
}

function drawDragonClaw(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: number,
  clawCol: string,
  edge: string,
): void {
  // 三根收束锋利的弧形弯爪（避免过宽重叠）
  poly(ctx, [[x, y - 0.2], [x + dir * 2.5, y - 0.6], [x + dir * 0.7, y + 0.8]], clawCol, edge, 0.34);
  poly(ctx, [[x, y + 0.3], [x + dir * 2.6, y + 1.3], [x + dir * 0.3, y + 1.4]], clawCol, edge, 0.34);
  poly(ctx, [[x - dir * 0.3, y + 0.6], [x + dir * 1.1, y + 2.5], [x - dir * 0.8, y + 1.4]], clawCol, edge, 0.34);
}

function paintEvilDragonKing(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const scaleLit = opts.dim ? '#676173' : '#3b334a';
  const scaleMid = opts.dim ? '#4a4652' : '#221c2e';
  const scaleDark = opts.dim ? '#302d36' : '#120e1a';
  const abyss = opts.dim ? '#b88ecc' : '#de6eff';
  const clawCol = opts.dim ? '#c2b9a8' : '#e8dec8';
  const f = opts.pose?.joints?.front;
  const w = wingStroke(opts, 2.2, 0.2, 1.3);
  const breath = f ? f.aim * 0.12 + f.release * 0.2 - f.load * 0.14 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  const sy = opts.airborne ? 10.6 : 1.4;
  drawGroundShadow(ctx, 0.2, sy, 15.8 * w.shadowScale, 5.2 * w.shadowScale, opts.airborne ? 0.28 : 0.4);
  if (opts.airborne) {
    ctx.beginPath();
    ctx.ellipse(0.2, sy, 15.0 * w.shadowScale, 4.8 * w.shadowScale, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(222, 110, 255, 0.44)';
    ctx.lineWidth = 0.95;
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(f ? (f.release - f.load) * 2.6 : 0, w.lift);
  ctx.rotate(w.pitch * 0.9);

  // 1. 宏大遮天双侧黑曜皇龙巨翼（三段关节沉重下拍 + 深渊紫焰气浪）
  drawEvilDragonWing(ctx, pal, m, 1, w);
  drawEvilDragonWing(ctx, pal, m, -1, w);
  if (w.gust > 0.08) drawWingGust(ctx, 0, -10.4, 17.6, 3.8, w.gust, 'rgba(222, 110, 255, 0.82)');

  // 2. 盘卷有力的粗长锯齿龙尾（自腰臀向下甩出并强势反卷，绝非马尾！）
  ctx.save();
  ctx.translate(-4.8, -9.6);
  ctx.rotate(Math.sin(w.ph - 1.1) * 0.09);
  ctx.translate(4.8, 9.6);
  ctx.beginPath();
  ctx.moveTo(-4.8, -8.8);
  ctx.quadraticCurveTo(-13.4, -3.2, -19.8, -7.2);
  ctx.quadraticCurveTo(-23.2, -9.8, -22.2, -14.8);
  ctx.quadraticCurveTo(-19.8, -10.8, -15.4, -8.6);
  ctx.quadraticCurveTo(-10.4, -6.8, -3.4, -11.4);
  ctx.closePath();
  ctx.fillStyle = scaleDark;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  for (const [sx, sy2] of [[-11.2, -6.2], [-15.8, -6.4], [-19.6, -8.8]] as const) {
    poly(ctx, [[sx - 1.2, sy2], [sx - 2.6, sy2 - 2.6], [sx + 0.4, sy2 - 0.8]], m.goldMid, m.edge, 0.34);
  }
  poly(ctx, [[-22.2, -14.8], [-25.6, -17.6], [-21.6, -17.0], [-20.0, -13.0]], abyss, m.edge, 0.48);
  ctx.restore();

  // 3. 远侧蹲伏后爪与高扬前爪（屈膝爬行猛兽四肢！）
  poly(ctx, [[1.8, -9.6], [5.8, -7.6], [7.6, -3.2], [4.6, -2.2], [3.6, -5.6], [1.2, -7.2]], scaleDark, m.edge, 0.54);
  drawDragonClaw(ctx, 6.2, -2.4, 1, clawCol, m.edge);
  poly(ctx, [[4.4, -17.6], [9.4, -16.6], [12.4, -12.6], [10.0, -11.6], [7.6, -14.4], [3.8, -15.0]], scaleDark, m.edge, 0.54);
  drawDragonClaw(ctx, 11.4, -12.2, 1, clawCol, m.edge);

  // 4. 挺拔收腰的昂首真龙胸躯（宽阔霸气龙胸 + 强劲收束龙腰 + 发光阵营腹鳞与深渊炉核，彻底告别马鞍！）
  poly(ctx, [
    [-5.8, -17.4], [0.8, -20.2], [6.2, -18.0], [5.8, -12.0],
    [2.6, -7.6], [-3.8, -7.4], [-6.6, -11.4],
  ], scaleMid, m.edge, 0.72);
  poly(ctx, [
    [-5.2, -17.0], [0.6, -19.6], [4.8, -17.6], [3.6, -12.4], [-4.8, -12.6],
  ], scaleLit);
  poly(ctx, [[-2.4, -18.6], [3.4, -18.2], [4.4, -14.4], [2.4, -8.4], [-1.8, -8.6], [-3.2, -14.2]], pal.mid, m.goldLit, 0.58);
  poly(ctx, [[-2.0, -18.2], [0.8, -18.0], [0.4, -8.6], [-1.6, -8.8]], pal.lit);
  poly(ctx, [[0.6, -17.4], [2.8, -15.2], [0.6, -12.6], [-1.6, -15.2]], abyss, '#ffffff', 0.42);
  magicGlow(ctx, opts, 0.6, -15.2, 4.0, abyss, 0.5);
  strokeSeg(ctx, -2.2, -12.0, 2.8, -11.8, m.goldLit, 0.75);
  strokeSeg(ctx, -1.8, -10.0, 2.2, -9.8, m.goldLit, 0.72);
  poly(ctx, [[-6.8, -18.4], [-2.8, -20.2], [-3.4, -15.8], [-7.4, -15.6]], scaleLit, m.goldLit, 0.56);
  poly(ctx, [[-6.6, -18.2], [-9.2, -21.2], [-4.8, -19.2]], m.goldLit, m.edge, 0.42);

  // 5. 近侧强健屈膝后龙腿与向外蓄势撕裂的前龙臂（前爪与后大腿完全错开，轮廓利落！）
  poly(ctx, [[-5.2, -10.2], [-1.2, -9.2], [-2.0, -4.4], [-5.4, -1.6], [-7.6, -2.4], [-4.8, -5.6], [-6.6, -7.8]], scaleLit, m.edge, 0.6);
  drawDragonClaw(ctx, -5.8, -1.8, 1, clawCol, m.edge);
  poly(ctx, [[-5.6, -16.8], [-9.8, -14.8], [-11.4, -11.4], [-9.0, -10.6], [-7.8, -13.4], [-4.2, -14.6]], scaleLit, m.edge, 0.58);
  drawDragonClaw(ctx, -10.2, -11.0, -1, clawCol, m.edge);

  // 6. 粗壮 S 形盘曲龙颈 + 背脊尖刺 + 威压爆棚的皇冠咆哮邪龙首
  ctx.save();
  ctx.translate(0.8, -19.2);
  ctx.rotate(breath - w.stroke * 0.04);
  ctx.translate(-0.8, 19.2);
  ctx.beginPath();
  ctx.moveTo(-2.4, -19.2);
  ctx.quadraticCurveTo(-5.8, -24.4, -1.2, -28.4);
  ctx.lineTo(4.2, -27.2);
  ctx.quadraticCurveTo(0.8, -23.6, 4.0, -18.2);
  ctx.closePath();
  ctx.fillStyle = scaleLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.65;
  ctx.stroke();
  for (const [nx, ny] of [[-4.6, -22.2], [-4.4, -25.4], [-2.4, -27.8]] as const) {
    poly(ctx, [[nx, ny], [nx - 3.4, ny - 1.6], [nx + 0.8, ny - 1.6]], m.goldLit, m.edge, 0.36);
  }
  poly(ctx, [[1.4, -19.0], [3.6, -18.8], [2.4, -25.4], [0.4, -25.2]], pal.lit);

  // 凶悍棱角皇龙首（压低怒眉 + 鼻角 + 獠牙怒吼大口）
  poly(ctx, [
    [-1.4, -28.8], [4.6, -29.8], [10.6, -26.8], [13.2, -24.2], [11.4, -22.8], [4.6, -24.6], [0.4, -25.4],
  ], scaleMid, m.edge, 0.62);
  poly(ctx, [[10.4, -26.6], [13.4, -27.8], [11.8, -25.0]], m.goldLit, m.edge, 0.42);
  poly(ctx, [[2.6, -24.6], [10.8, -21.2], [9.4, -19.6], [1.6, -23.0]], scaleDark, m.edge, 0.56);
  poly(ctx, [[6.8, -24.0], [7.8, -22.2], [8.6, -23.8]], '#ffffff');
  poly(ctx, [[9.6, -23.4], [10.6, -21.8], [11.2, -23.2]], '#ffffff');
  poly(ctx, [[7.4, -21.4], [8.4, -22.8], [9.2, -21.2]], '#ffffff');
  poly(ctx, [[1.6, -29.2], [-6.8, -36.4], [4.0, -29.4]], m.goldLit, m.edge, 0.5);
  poly(ctx, [[4.2, -29.4], [-1.8, -35.0], [6.4, -29.0]], m.goldMid, m.edge, 0.46);
  poly(ctx, [[0.8, -26.4], [-4.0, -28.2], [1.4, -25.0]], m.goldLit, m.edge, 0.4);
  poly(ctx, [[4.6, -27.6], [7.2, -26.8], [5.8, -26.0]], abyss);
  poly(ctx, [[8.4, -23.2], [16.8, -23.8], [13.6, -21.8], [16.2, -19.8], [8.0, -21.8]], abyss);
  poly(ctx, [[9.0, -22.8], [13.8, -22.2], [9.2, -21.6]], '#fae6ff');
  magicGlow(ctx, opts, 13.6, -22.0, 4.4, abyss, 1.4);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   10. 魔龙卵（dragon-egg · E6 召唤 · 60 金 · 25甲 / 12魔抗 / 140血 · 2回合孵化）
   陨落焦坑中的巨型黑曜鳞甲魔龙卵：切面黑曜巨卵 + 脉动紫红魔纹裂隙 + 黑晶护棘与阵营封印环
   ========================================================================= */
function paintDragonEgg(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const obsLit = opts.dim ? '#6c6874' : '#413a50';
  const obsMid = opts.dim ? '#4e4b54' : '#262133';
  const obsDark = opts.dim ? '#353338' : '#15111f';
  const vein = opts.dim ? '#b38cc4' : '#df6eff';
  const pulse = opts.idle ? Math.sin(opts.idle.wheel * 2.6) : 0;
  const wobble = opts.idle ? Math.max(0, Math.sin(opts.idle.wheel * 1.1)) ** 8 * Math.sin(opts.idle.wheel * 16) * 0.065 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 0.8, 1.4, 12.2, 4.6, 0.36);

  // 陨落焦石坑底座 + 阵营封印法环
  ctx.beginPath();
  ctx.ellipse(0, 0.8, 11.6, 4.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = obsDark;
  ctx.fill();
  ctx.strokeStyle = pal.mid;
  ctx.lineWidth = 1.15;
  ctx.stroke();

  // 后排黑曜岩晶刺
  poly(ctx, [[-9.6, -0.4], [-11.4, -7.8], [-6.6, -2.4]], obsMid, m.edge, 0.48);
  poly(ctx, [[9.6, -0.4], [11.4, -7.8], [6.6, -2.4]], obsMid, m.edge, 0.48);

  // 巨型厚甲黑曜魔龙卵本体（孵化脉动微颤！）
  ctx.save();
  ctx.rotate(wobble);
  ctx.scale(1 + pulse * 0.025, 1 - pulse * 0.02);
  const eggGrad = ctx.createRadialGradient(-3.6, -13.6, 1.8, 0, -9.6, 13.6);
  eggGrad.addColorStop(0, obsLit);
  eggGrad.addColorStop(0.55, obsMid);
  eggGrad.addColorStop(1, obsDark);
  ctx.beginPath();
  ctx.moveTo(-8.8, -0.4);
  ctx.bezierCurveTo(-10.2, -10.8, -5.8, -21.2, 0.0, -21.6);
  ctx.bezierCurveTo(5.8, -21.2, 10.2, -10.8, 8.8, -0.4);
  ctx.quadraticCurveTo(0, 2.8, -8.8, -0.4);
  ctx.closePath();
  ctx.fillStyle = eggGrad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // 卵壳脉动紫红魔力孵化裂纹 + 中央发光菱印
  strokeSeg(ctx, 0.0, -19.2, -2.4, -13.2, vein, 1.05);
  strokeSeg(ctx, -2.4, -13.2, 1.8, -8.4, vein, 1.1);
  strokeSeg(ctx, 1.8, -8.4, -1.6, -2.6, vein, 0.95);
  strokeSeg(ctx, 0.0, -19.2, 3.8, -14.0, vein, 0.85);
  strokeSeg(ctx, 1.8, -8.4, 5.4, -6.4, vein, 0.8);
  poly(ctx, [[0.0, -12.6], [2.4, -9.8], [0.0, -7.0], [-2.4, -9.8]], pal.lit, vein, 0.65);
  magicGlow(ctx, opts, 0.0, -9.8, 4.4, vein, 0.4);
  ctx.restore();

  // 底部环绕阵营晶石束带
  poly(ctx, [[-8.8, -2.2], [-4.8, -5.2], [0.0, -1.8], [4.8, -5.2], [8.8, -2.2], [6.4, 1.6], [-6.4, 1.6]], pal.mid, m.edge, 0.5);

  ctx.restore();
}

/* =========================================================================
   11. 魔龙（magic-dragon · E6 召唤 · 300 金 · 空 · 34攻 / 22魔 / 150血）
   迅猛俯冲奥术晶鳞魔龙（修长凶猛俯冲体态 + 凌空大展紫晶双翼 + 锯齿晶棘长尾 + 张爪獠牙咆哮，与邪龙王形成阶梯感！）：
   紫靛晶鳞斜冲龙躯 + 发光青蓝腹鳞与阵营胸甲 + 晶刺 S 形长颈 + 张开利爪 + 雷晶吐息
   ========================================================================= */
function drawMagicDragonWing(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyEra2Mat,
  side: -1 | 1,
  w: WingKinematics,
): void {
  const isLeft = side === -1;
  const ox = isLeft ? -2.8 : 2.2;
  const oy = isLeft ? -14.4 : -15.4;
  const ex = isLeft ? -9.6 : 8.2;
  const ey = isLeft ? -23.8 : -24.6;
  const wx = isLeft ? -15.8 : 13.8;
  const wy = isLeft ? -31.4 : -31.0;
  const tx = isLeft ? -22.6 : 19.4;
  const ty = isLeft ? -22.0 : -21.8;
  const f1x = isLeft ? -18.8 : 16.2;
  const f1y = isLeft ? -13.6 : -14.2;
  const f2x = isLeft ? -11.8 : 10.4;
  const f2y = isLeft ? -11.2 : -11.8;
  const p = (x: number, y: number): [number, number] => frontWingPt(ox, oy, x, y, side, w, 23, 1.02);

  const po = p(ox, oy);
  const pe = p(ex, ey);
  const pw = p(wx, wy);
  const pt = p(tx, ty);
  const pf1 = p(f1x, f1y);
  const pf2 = p(f2x, f2y);

  const grad = ctx.createLinearGradient(po[0], po[1], pt[0], pw[1]);
  grad.addColorStop(0, isLeft ? pal.mid : pal.shade);
  grad.addColorStop(0.45, isLeft ? '#4e3da8' : '#322673');
  grad.addColorStop(1, isLeft ? '#2772b8' : '#1a497d');

  ctx.beginPath();
  ctx.moveTo(po[0], po[1]);
  ctx.lineTo(pe[0], pe[1]);
  ctx.lineTo(pw[0], pw[1]);
  ctx.quadraticCurveTo(...p(isLeft ? -20.2 : 17.6, wy + 2.8), pt[0], pt[1]);
  ctx.quadraticCurveTo(...p(isLeft ? -19.8 : 17.0, ty + 4.4), pf1[0], pf1[1]);
  ctx.quadraticCurveTo(...p(isLeft ? -14.8 : 12.8, f1y - 0.6), pf2[0], pf2[1]);
  ctx.quadraticCurveTo(...p(ox + side * 2.2, oy + 2.8), ...p(ox, oy + 2.4));
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.56;
  ctx.stroke();

  const boneCol = isLeft ? '#3e296b' : '#251742';
  const veinCol = isLeft ? '#7ff4ff' : '#4ba0b8';
  strokeSeg(ctx, po[0], po[1], pe[0], pe[1], boneCol, 2.0);
  strokeSeg(ctx, pe[0], pe[1], pw[0], pw[1], boneCol, 1.8);
  strokeSeg(ctx, pw[0], pw[1], pt[0], pt[1], veinCol, 1.0);
  strokeSeg(ctx, pw[0], pw[1], pf1[0], pf1[1], isLeft ? pal.lit : pal.mid, 0.82);
  strokeSeg(ctx, pw[0], pw[1], pf2[0], pf2[1], veinCol, 0.72);
  poly(ctx, [p(wx - side * 0.6, wy + 0.4), p(wx + side * 1.2, wy - 3.2), p(wx + side * 1.6, wy + 1.0)], '#9ff8ff', m.edge, 0.38);
}

function paintMagicDragon(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const drgLit = opts.dim ? '#8a82a3' : '#6c48ad';
  const drgMid = opts.dim ? '#67617a' : '#462a7d';
  const drgDark = opts.dim ? '#454152' : '#261547';
  const arc = opts.dim ? '#a6c6cf' : '#7ef4ff';
  const clawCol = opts.dim ? '#c2cdd4' : '#e6fbff';
  const f = opts.pose?.joints?.front;
  const w = wingStroke(opts, 2.8, 0.9, 1.15);
  const breath = f ? f.aim * 0.12 + f.release * 0.2 - f.load * 0.14 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  const sy = opts.airborne ? 10.2 : 1.2;
  drawGroundShadow(ctx, 0.4, sy, 13.4 * w.shadowScale, 4.4 * w.shadowScale, opts.airborne ? 0.24 : 0.36);
  if (opts.airborne) {
    ctx.beginPath();
    ctx.ellipse(0.4, sy, 12.6 * w.shadowScale, 4.0 * w.shadowScale, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(126, 244, 255, 0.34)';
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(f ? (f.release - f.load) * 2.5 : 0, w.lift);
  ctx.rotate(w.pitch * 0.9);

  // 1. 凌空展翼紫晶双魔翼（三段关节强力下拍 + 奥术风压气浪）
  drawMagicDragonWing(ctx, pal, m, 1, w);
  drawMagicDragonWing(ctx, pal, m, -1, w);
  if (w.gust > 0.08) drawWingGust(ctx, 0, -9.8, 15.2, 3.2, w.gust, 'rgba(126, 244, 255, 0.8)');

  // 2. 修长灵动 S 形甩尾 + 晶刃尾矛
  ctx.save();
  ctx.translate(-4.6, -9.2);
  ctx.rotate(Math.sin(w.ph - 1.0) * 0.09);
  ctx.translate(4.6, 9.2);
  ctx.beginPath();
  ctx.moveTo(-4.6, -8.8);
  ctx.quadraticCurveTo(-12.6, -4.4, -18.0, -7.8);
  ctx.quadraticCurveTo(-21.2, -10.0, -19.8, -14.2);
  ctx.quadraticCurveTo(-17.8, -10.8, -13.8, -8.8);
  ctx.quadraticCurveTo(-9.6, -7.4, -3.4, -10.8);
  ctx.closePath();
  ctx.fillStyle = drgDark;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.52;
  ctx.stroke();
  poly(ctx, [[-19.8, -14.2], [-22.6, -16.8], [-19.0, -15.8], [-18.2, -12.8]], arc, m.edge, 0.42);
  ctx.restore();

  // 3. 远侧凌空抓握前后龙爪
  poly(ctx, [[1.8, -9.2], [5.4, -7.4], [6.8, -3.4], [4.4, -2.6], [3.6, -5.6], [1.2, -7.0]], drgDark, m.edge, 0.48);
  drawDragonClaw(ctx, 5.6, -2.8, 1, clawCol, m.edge);
  poly(ctx, [[4.0, -15.6], [8.6, -14.4], [11.2, -10.8], [9.2, -10.0], [7.0, -12.6], [3.6, -13.4]], drgDark, m.edge, 0.48);
  drawDragonClaw(ctx, 10.2, -10.4, 1, clawCol, m.edge);

  // 4. 俯冲掠袭的修长强健龙躯 + 发光青蓝腹鳞与阵营护胸鳞（无马鞍！）
  poly(ctx, [
    [-5.0, -15.6], [1.2, -17.6], [5.8, -15.8], [5.2, -10.6],
    [2.2, -7.4], [-3.4, -7.4], [-5.8, -10.6],
  ], drgMid, m.edge, 0.62);
  poly(ctx, [
    [-4.6, -15.2], [1.0, -17.0], [4.6, -15.4], [3.2, -11.0], [-4.2, -11.4],
  ], drgLit);
  poly(ctx, [[-1.8, -16.4], [3.2, -16.0], [3.8, -12.6], [2.0, -8.2], [-1.4, -8.4], [-2.4, -12.4]], pal.mid, arc, 0.52);
  poly(ctx, [[-1.4, -16.0], [0.8, -15.8], [0.4, -8.4], [-1.2, -8.6]], pal.lit);
  poly(ctx, [[0.8, -15.2], [2.2, -13.4], [0.8, -11.4], [-0.6, -13.4]], arc, '#ffffff', 0.36);
  magicGlow(ctx, opts, 0.8, -13.4, 3.2, arc, 0.7);

  // 5. 近侧屈膝后爪与向外舒展的前掠龙爪（与后腿完全分离！）
  poly(ctx, [[-4.4, -9.8], [-1.0, -8.8], [-1.8, -4.4], [-4.6, -2.0], [-6.4, -2.8], [-4.2, -5.6], [-5.6, -7.8]], drgLit, m.edge, 0.52);
  drawDragonClaw(ctx, -5.0, -2.2, 1, clawCol, m.edge);
  poly(ctx, [[-4.6, -15.0], [-8.6, -13.2], [-9.8, -10.0], [-7.8, -9.2], [-6.8, -11.8], [-3.4, -13.2]], drgLit, m.edge, 0.52);
  drawDragonClaw(ctx, -8.8, -9.6, -1, clawCol, m.edge);

  // 6. 迅捷前探的 S 形晶棘龙颈 + 锐利晶角獠牙魔龙首 + 奥术吐息电弧
  ctx.save();
  ctx.translate(1.4, -16.8);
  ctx.rotate(breath - w.stroke * 0.04);
  ctx.translate(-1.4, 16.8);
  ctx.beginPath();
  ctx.moveTo(-1.2, -17.0);
  ctx.quadraticCurveTo(-3.4, -21.8, 1.4, -25.2);
  ctx.lineTo(5.8, -24.0);
  ctx.quadraticCurveTo(2.4, -20.8, 4.4, -16.2);
  ctx.closePath();
  ctx.fillStyle = drgLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.58;
  ctx.stroke();
  for (const [nx, ny] of [[-2.4, -19.8], [-1.8, -22.4], [0.2, -24.4]] as const) {
    poly(ctx, [[nx, ny], [nx - 2.8, ny - 1.4], [nx + 0.6, ny - 1.4]], arc, m.edge, 0.34);
  }
  poly(ctx, [
    [1.2, -25.6], [6.4, -26.2], [11.4, -23.4], [13.4, -21.2], [11.8, -20.2], [6.2, -21.8], [2.4, -22.6],
  ], drgMid, m.edge, 0.56);
  poly(ctx, [[4.2, -21.8], [11.2, -18.8], [10.0, -17.4], [3.2, -20.4]], drgDark, m.edge, 0.5);
  poly(ctx, [[8.0, -21.2], [8.8, -19.8], [9.4, -21.0]], '#ffffff');
  poly(ctx, [[10.4, -20.6], [11.2, -19.4], [11.6, -20.4]], '#ffffff');
  poly(ctx, [[3.4, -25.8], [-3.2, -31.2], [5.4, -25.8]], arc, m.edge, 0.44);
  poly(ctx, [[5.6, -25.8], [1.4, -30.2], [7.4, -25.4]], '#b8faff', m.edge, 0.4);
  poly(ctx, [[6.2, -24.2], [8.4, -23.6], [7.2, -22.8]], arc);
  poly(ctx, [[9.6, -20.4], [16.4, -21.0], [13.8, -19.4], [15.8, -17.8], [9.2, -19.2]], arc);
  poly(ctx, [[10.2, -20.0], [14.0, -19.6], [10.2, -19.2]], '#ffffff');
  magicGlow(ctx, opts, 13.8, -19.6, 3.8, arc, 1.5);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

export const FANTASY_ERA56_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  // 时代 5（7）
  'unicorn-knight': { paint: paintUnicornKnight, ringRx: 13.4, ringRy: 5.6, barY: 5.8, hitTop: 31 },
  'stone-giant': { paint: paintStoneGiant, ringRx: 13.4, ringRy: 5.7, barY: 6.0, hitTop: 30 },
  'bone-dragon': { paint: paintBoneDragon, ringRx: 13.4, ringRy: 5.3, barY: 3.6, hitTop: 34 },
  demon: { paint: paintDemon, ringRx: 12.6, ringRy: 5.1, barY: 3.6, hitTop: 32 },
  'elf-queen': { paint: paintElfQueen, ringRx: 11.6, ringRy: 4.9, barY: 5.0, hitTop: 30 },
  archmage: { paint: paintArchmage, ringRx: 12.0, ringRy: 5.0, barY: 5.2, hitTop: 32 },
  angel: { paint: paintAngel, ringRx: 13.0, ringRy: 5.2, barY: 3.6, hitTop: 33 },
  // 时代 6（4）
  'sword-saint': { paint: paintSwordSaint, ringRx: 12.2, ringRy: 5.1, barY: 5.2, hitTop: 31 },
  'evil-dragon-king': { paint: paintEvilDragonKing, ringRx: 15.2, ringRy: 5.9, barY: 3.8, hitTop: 40 },
  'dragon-egg': { paint: paintDragonEgg, ringRx: 12.4, ringRy: 5.2, barY: 5.6, hitTop: 24 },
  'magic-dragon': { paint: paintMagicDragon, ringRx: 13.6, ringRy: 5.4, barY: 3.6, hitTop: 35 },
};
