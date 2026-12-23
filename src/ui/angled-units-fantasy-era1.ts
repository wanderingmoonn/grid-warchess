/**
 * 「奇想」（Fantasy）时代 1（青铜原始阶）全 7 个兵种与建筑的斜俯视 3D 微缩沙盘绘制模块。
 *
 * 严格遵守时代 1 材料克制与进阶留白原则：
 * - 全部使用原木、碎石、兽皮、骨饰、粗麻与原始锤打青铜，**绝不提前使用冷钢板甲或炫目高阶魔法特效**，
 *   为时代 2~6 的精锐骑士团、法师、重甲荒兽、英雄与巨龙留出清晰阶梯；
 * - 保持 4.8 头身写实微缩战棋比例、西北受光 / 东南背光立体塑形、无浮空头颅与 3/4 透视对称双翼。
 *
 * 覆盖单位（7/7）：
 * 1. goblin-grunt        哥布林小兵（20金 · 战营炮灰）
 * 2. goblin-spearthrower 哥布林投矛手（45金 · 林间掷矛）
 * 3. poison-bat          蝙蝠（35金 · 空中三连击）
 * 4. zombie              僵尸（45金 · 盾墙肉盾）
 * 5. serpent-man         蛇人（72金 · 一代最高 8 甲 + 淬毒）
 * 6. orc-shaman          兽人萨满（95金 · 部落图腾治疗光环）
 * 7. goblin-warcamp      哥布林战营（160金 · 原木兽皮召唤营地）
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import { hasGroundProjection, reactRank } from './combat-reaction.ts';
import { walkingLegs, type Step } from './march.ts';
import { breathe, flutter, settle } from './idle.ts';
import type { LimbPose } from './combat-joints.ts';
import { flapPhase, magicGlow } from './combat-fantasy.ts';

interface FantasyEra1Mat {
  edge: string;
  edgeSoft: string;
  // 哥布林偏黄绿枯草皮色
  gobLit: string;
  gobMid: string;
  gobShade: string;
  // 兽人厚重橄榄棕绿皮色
  orcLit: string;
  orcMid: string;
  orcShade: string;
  // 僵尸灰绿苍白腐肤
  zombLit: string;
  zombMid: string;
  zombShade: string;
  // 蛇人厚重青铜翡翠硬鳞
  serpLit: string;
  serpMid: string;
  serpShade: string;
  serpBelly: string;
  // 蝙蝠暗烟褐皮毛与翼膜
  batBody: string;
  batBodyLit: string;
  batWingLit: string;
  batWingMid: string;
  batWingShade: string;
  // 时代 1 原始通用材料（原木 / 兽皮 / 粗麻 / 骨饰 / 原始青铜 / 锈铁）
  woodLit: string;
  woodMid: string;
  woodDark: string;
  hideLit: string;
  hideMid: string;
  hideDark: string;
  clothLit: string;
  clothMid: string;
  clothShade: string;
  boneLit: string;
  boneMid: string;
  boneShade: string;
  bronzeLit: string;
  bronzeMid: string;
  bronzeShade: string;
  rustMid: string;
  rustDark: string;
  // 极克制机制提示色（毒液微绿 / 萨满草药微光 / 营火余烬）
  venom: string;
  herbGlow: string;
  fireLit: string;
  fireMid: string;
}

function getMat(dim: boolean): FantasyEra1Mat {
  return {
    edge: dim ? 'rgba(40, 38, 34, 0.62)' : 'rgba(30, 25, 20, 0.76)',
    edgeSoft: dim ? 'rgba(44, 42, 38, 0.40)' : 'rgba(36, 30, 24, 0.48)',
    gobLit: dim ? '#9ea38c' : '#96ad5a',
    gobMid: dim ? '#828773' : '#738c3e',
    gobShade: dim ? '#5d6153' : '#4a5e25',
    orcLit: dim ? '#949988' : '#7d9354',
    orcMid: dim ? '#767a6c' : '#5d723a',
    orcShade: dim ? '#54574e' : '#3c4d24',
    zombLit: dim ? '#aeb3aa' : '#a9b5a0',
    zombMid: dim ? '#8e938b' : '#82917a',
    zombShade: dim ? '#676b65' : '#586652',
    serpLit: dim ? '#97a69c' : '#65967e',
    serpMid: dim ? '#75827a' : '#3f6c58',
    serpShade: dim ? '#505954' : '#264639',
    serpBelly: dim ? '#c2bcad' : '#d4c398',
    batBody: dim ? '#5c5854' : '#4a3d38',
    batBodyLit: dim ? '#78736e' : '#6b5952',
    batWingLit: dim ? '#827c76' : '#785f55',
    batWingMid: dim ? '#635e59' : '#57433c',
    batWingShade: dim ? '#45413e' : '#382a26',
    woodLit: dim ? '#9f9689' : '#ad8252',
    woodMid: dim ? '#7f776c' : '#855e37',
    woodDark: dim ? '#59534b' : '#54391f',
    hideLit: dim ? '#a69e92' : '#b28f64',
    hideMid: dim ? '#878075' : '#8c6943',
    hideDark: dim ? '#5e5952' : '#593e24',
    clothLit: dim ? '#c7c1b6' : '#ddd2bb',
    clothMid: dim ? '#a6a095' : '#bcae92',
    clothShade: dim ? '#7f7a71' : '#8b7d64',
    boneLit: dim ? '#d1ccc2' : '#ece2cb',
    boneMid: dim ? '#b0aba1' : '#cbbd9f',
    boneShade: dim ? '#827e76' : '#8f826a',
    bronzeLit: dim ? '#c4ba9d' : '#dfb868',
    bronzeMid: dim ? '#9c937c' : '#b58a3a',
    bronzeShade: dim ? '#6e6858' : '#785820',
    rustMid: dim ? '#7a7570' : '#75665b',
    rustDark: dim ? '#54504c' : '#4a403a',
    venom: dim ? '#8ca87d' : '#73c948',
    herbGlow: dim ? 'rgba(130, 165, 130, 0.28)' : 'rgba(98, 206, 132, 0.42)',
    fireLit: dim ? '#c7b497' : '#f4b94b',
    fireMid: dim ? '#a3896e' : '#d6682c',
  };
}

function poly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  fill: string | CanvasGradient,
  stroke?: string,
  lw = 0.56,
): void {
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]![0], pts[i]![1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

function strokeSeg(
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

function drawGroundShadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, alpha = 0.32): void {
  if (hasGroundProjection(ctx)) return;
  ctx.fillStyle = `rgba(26, 22, 16, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0.12, 0, Math.PI * 2);
  ctx.fill();
}

/* =========================================================================
   1. 哥布林小兵（goblin-grunt · 20 金 · 战营召唤炮灰）
   双人佝偻绿皮散兵：破麻腰布 + 阵营碎布条 + 粗糙木棒 / 缺口锈短刀（无盔无甲无盾）
   ========================================================================= */
function drawGoblinGruntBody(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyEra1Mat,
  weapon: 'club' | 'knife',
  opts: AngledUnitPaintOpts,
  step?: Step,
  j?: LimbPose,
): void {
  drawGroundShadow(ctx, 1.4, 0.5, 4.0, 1.6);

  // 细瘦屈膝双腿（佝偻冲前）
  if (step?.weight) {
    walkingLegs(ctx, step, m.edge, m.gobMid, m.gobShade, m.gobShade, 5.6);
  } else {
    poly(ctx, [[-1.8, -5.6], [-0.4, -5.6], [-1.6, -1.6], [-2.7, -1.8]], m.gobShade, m.edge, 0.48);
    poly(ctx, [[-2.9, -1.8], [-1.3, -1.6], [-1.2, 0.1], [-3.0, 0.0]], m.gobShade);
    poly(ctx, [[0.2, -5.5], [1.6, -5.5], [2.4, -1.4], [1.0, -1.6]], m.gobMid, m.edge, 0.48);
    poly(ctx, [[0.8, -1.6], [2.5, -1.4], [2.7, 0.3], [0.8, 0.3]], m.gobLit);
  }

  ctx.save();
  breathe(ctx, opts.idle, weapon === 'knife');
  if (j?.lean) settle(ctx, 0, -6.5, j.lean);

  // 破烂锯齿粗麻腰布（赤膊露瘦肋，完全无甲）
  poly(ctx, [
    [-2.4, -7.2], [2.3, -7.1], [2.6, -4.5], [1.2, -5.2], [0.1, -4.2], [-1.2, -5.1], [-2.6, -4.4],
  ], m.clothShade, m.edge, 0.48);
  poly(ctx, [[-2.3, -7.0], [0.2, -7.0], [0.0, -4.4], [-2.4, -4.6]], m.clothMid);
  // 瘦小佝偻前倾赤膊绿皮躯干（弓背轮廓）
  const lean = weapon === 'club' ? 1.0 : 0.7;
  poly(ctx, [[-2.3 + lean, -11.3], [1.9 + lean, -11.0], [2.0, -6.9], [-2.2, -7.0]], m.gobMid, m.edge, 0.52);
  poly(ctx, [[-2.0 + lean, -11.1], [0.3 + lean, -10.9], [0.1, -7.0], [-2.0, -7.1]], m.gobLit);
  // 简陋阵营斜肩碎布条（低阶辨识）
  poly(ctx, [[-2.0 + lean, -11.1], [-0.5 + lean, -11.0], [1.9, -7.2], [0.7, -7.1]], pal.mid);
  poly(ctx, [[-1.9 + lean, -11.0], [-1.1 + lean, -11.0], [0.4, -8.8], [-0.3, -8.8]], pal.lit);

  // 实心前探脖颈 + 尖耳尖鼻哥布林头（零浮空）
  const hx = lean + 0.6;
  const hy = -12.9;
  poly(ctx, [[hx - 1.2, -11.8], [hx + 0.8, -11.6], [hx + 0.6, -10.3], [hx - 1.3, -10.5]], m.gobShade);
  // 远侧后掠长尖耳
  poly(ctx, [[hx - 0.6, hy - 0.6], [hx - 3.6, hy - 2.2], [hx - 2.8, hy - 0.4], [hx - 0.8, hy + 0.2]], m.gobShade, m.edge, 0.42);
  // 头部与尖下巴尖鼻
  poly(ctx, [
    [hx - 1.6, hy - 1.2], [hx + 0.8, hy - 1.6], [hx + 2.0, hy - 0.4],
    [hx + 2.8, hy + 0.3], [hx + 1.4, hy + 1.4], [hx - 1.1, hy + 1.5], [hx - 1.7, hy + 0.3],
  ], m.gobMid, m.edge, 0.52);
  poly(ctx, [
    [hx - 1.4, hy - 1.0], [hx + 0.6, hy - 1.4], [hx + 1.5, hy - 0.3], [hx + 0.3, hy + 1.2], [hx - 1.4, hy + 0.2],
  ], m.gobLit);
  // 近侧长尖耳
  poly(ctx, [[hx - 1.2, hy - 0.3], [hx - 4.4, hy - 1.3], [hx - 3.3, hy + 0.4], [hx - 1.1, hy + 0.5]], m.gobLit, m.edge, 0.44);
  // 破旧阵营额巾（仅一小条碎布，绝不戴头盔）
  poly(ctx, [[hx - 1.7, hy - 1.2], [hx + 1.4, hy - 1.4], [hx + 1.5, hy - 0.6], [hx - 1.7, hy - 0.5]], pal.mid);
  // 小黄眼点
  ctx.fillStyle = m.fireLit;
  ctx.fillRect(hx + 0.6, hy - 0.3, 0.9, 0.6);

  // 粗糙原始武器 + 完整双臂（补齐左平衡爪臂，无独臂违和）
  poly(ctx, [[-2.3 + lean, -10.4], [-1.0 + lean, -10.2], [-3.2, -7.8], [-4.2, -8.5]], m.gobShade, m.edge, 0.44);
  ctx.save();
  const swing = (j?.strike ?? 0) * 1.12 - (j?.load ?? 0) * 0.62;
  if (swing) settle(ctx, 1.4 + lean, -10.2, swing);
  if (weapon === 'club') {
    // 粗糙带节木棒（高举前挥）
    poly(ctx, [[0.8 + lean, -10.5], [2.1 + lean, -10.1], [4.4, -12.4], [3.4, -13.2]], m.gobLit, m.edge, 0.46);
    poly(ctx, [
      [3.0, -12.0], [4.0, -12.4], [6.6, -17.6], [5.0, -18.2], [2.6, -12.6],
    ], m.woodMid, m.edge, 0.48);
    poly(ctx, [[3.2, -12.4], [5.5, -17.9], [5.0, -18.1], [2.8, -12.6]], m.woodLit);
    // 木棒绑碎骨钉
    poly(ctx, [[5.5, -17.2], [6.8, -17.5], [6.0, -16.4]], m.boneMid, m.edgeSoft, 0.35);
  } else {
    // 低位突刺的缺口锈铁短砍刀（与前排木棒上下错开，剪影互不纠缠）
    poly(ctx, [[0.6 + lean, -10.2], [1.9 + lean, -9.8], [4.0, -7.8], [3.2, -6.9]], m.gobLit, m.edge, 0.46);
    strokeSeg(ctx, 2.7, -7.3, 4.1, -7.9, m.woodDark, 1.15);
    poly(ctx, [
      [3.9, -8.0], [7.8, -9.2], [7.2, -7.8], [5.8, -7.7], [4.0, -7.1],
    ], m.rustMid, m.edge, 0.44);
    strokeSeg(ctx, 4.1, -7.9, 7.6, -9.0, m.boneMid, 0.36);
  }
  ctx.restore();
  ctx.restore();
}

function paintGoblinGrunt(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 后排持锈刀哥布林（适度拉开间距，武器与前排零遮挡）
  ctx.save();
  ctx.translate(-4.2, -2.6);
  reactRank(ctx, opts, true);
  ctx.scale(0.92, 0.92);
  drawGoblinGruntBody(ctx, pal, m, 'knife', opts, opts.march?.back, opts.pose?.joints?.back);
  ctx.restore();

  // 前排举木棒哥布林
  ctx.save();
  ctx.translate(3.5, 1.6);
  reactRank(ctx, opts, false);
  ctx.scale(0.98, 0.98);
  drawGoblinGruntBody(ctx, pal, m, 'club', opts, opts.march?.front, opts.pose?.joints?.front);
  ctx.restore();

  ctx.restore();
}

/* =========================================================================
   2. 哥布林投矛手（goblin-spearthrower · 45 金 · 射程 3 / 穿林）
   双人敏捷林间掷矛哥布林：兽皮背带 + 柳条标枪筒 + 蓄势待发的骨尖短标枪
   ========================================================================= */
function drawGoblinThrowerBody(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyEra1Mat,
  throwing: boolean,
  opts: AngledUnitPaintOpts,
  step?: Step,
  j?: LimbPose,
): void {
  drawGroundShadow(ctx, 1.6, 0.5, 4.3, 1.7);

  // 弓步低伏双腿（穿林疾奔感）
  if (step?.weight) {
    walkingLegs(ctx, step, m.edge, m.gobMid, m.gobShade, m.hideDark, 5.8);
  } else {
    poly(ctx, [[-2.2, -5.8], [-0.6, -5.8], [-2.8, -1.2], [-4.0, -1.5]], m.gobShade, m.edge, 0.48);
    poly(ctx, [[0.2, -5.8], [1.8, -5.8], [3.2, -1.0], [1.8, -1.2]], m.gobMid, m.edge, 0.48);
    // 兽皮缠脚绑带
    poly(ctx, [[-3.8, -1.7], [-2.5, -1.4], [-2.4, 0.2], [-3.9, 0.1]], m.hideDark);
    poly(ctx, [[1.7, -1.3], [3.2, -1.1], [3.4, 0.4], [1.7, 0.4]], m.hideMid);
  }

  ctx.save();
  breathe(ctx, opts.idle, !throwing);
  if (j?.lean) settle(ctx, 0, -6.5, j.lean);

  // 背后柳条标枪筒（插着两根备用标枪，一眼区分普通小兵与投矛手！）
  poly(ctx, [[-4.4, -12.6], [-2.2, -12.2], [-1.0, -7.2], [-3.2, -7.6]], m.hideMid, m.edge, 0.48);
  strokeSeg(ctx, -3.6, -12.4, -5.2, -15.4, m.woodLit, 0.95);
  strokeSeg(ctx, -2.6, -12.2, -4.0, -15.6, m.woodMid, 0.95);
  poly(ctx, [[-5.0, -15.2], [-5.9, -16.8], [-4.4, -15.8]], m.boneLit);
  poly(ctx, [[-3.8, -15.4], [-4.5, -17.0], [-3.2, -15.9]], m.boneLit);

  // 简陋兽皮坎肩与阵营围巾腰带（比炮灰小兵多一层轻皮装备，仍无金属甲）
  const lean = throwing ? 1.1 : 0.6;
  poly(ctx, [[-2.4, -7.4], [2.4, -7.2], [2.7, -4.8], [-2.5, -5.0]], m.hideDark, m.edge, 0.5);
  poly(ctx, [[-2.1 + lean, -11.8], [2.2 + lean, -11.4], [2.2, -7.1], [-2.2, -7.2]], m.hideMid, m.edge, 0.54);
  poly(ctx, [[-1.9 + lean, -11.6], [0.4 + lean, -11.4], [0.2, -7.2], [-2.0, -7.3]], m.hideLit);
  // 阵营猎手围巾（领口鲜明识色 + 飘带）
  poly(ctx, [[-2.2 + lean, -11.8], [2.2 + lean, -11.5], [1.8 + lean, -10.0], [-2.1 + lean, -10.3]], pal.mid, m.edgeSoft, 0.4);
  poly(ctx, [[-2.0 + lean, -11.7], [0.2 + lean, -11.6], [0.1 + lean, -10.2], [-1.9 + lean, -10.4]], pal.lit);
  poly(ctx, [[-2.0 + lean, -11.2], [-4.4 + lean, -9.8], [-3.8 + lean, -8.8], [-1.8 + lean, -10.4]], pal.shade);

  // 实心脖颈 + 尖耳猎手头 + 阵营羽毛抹额
  const hx = lean + 0.55;
  const hy = -13.4;
  poly(ctx, [[hx - 1.0, -12.3], [hx + 0.9, -12.0], [hx + 0.8, -10.8], [hx - 1.1, -11.0]], m.gobShade);
  poly(ctx, [[hx - 0.5, hy - 0.6], [hx - 3.6, hy - 2.3], [hx - 2.7, hy - 0.4], [hx - 0.7, hy + 0.2]], m.gobShade, m.edge, 0.42);
  poly(ctx, [
    [hx - 1.6, hy - 1.2], [hx + 0.9, hy - 1.6], [hx + 2.1, hy - 0.4],
    [hx + 2.7, hy + 0.3], [hx + 1.4, hy + 1.4], [hx - 1.1, hy + 1.5], [hx - 1.7, hy + 0.3],
  ], m.gobMid, m.edge, 0.52);
  poly(ctx, [
    [hx - 1.4, hy - 1.0], [hx + 0.7, hy - 1.4], [hx + 1.5, hy - 0.3], [hx + 0.3, hy + 1.2], [hx - 1.4, hy + 0.2],
  ], m.gobLit);
  poly(ctx, [[hx - 1.2, hy - 0.3], [hx - 4.4, hy - 1.3], [hx - 3.3, hy + 0.4], [hx - 1.1, hy + 0.5]], m.gobLit, m.edge, 0.44);
  poly(ctx, [[hx - 1.7, hy - 1.2], [hx + 1.5, hy - 1.4], [hx + 1.6, hy - 0.5], [hx - 1.7, hy - 0.4]], pal.lit);
  // 头侧小羽饰
  poly(ctx, [[hx - 1.2, hy - 1.3], [hx - 2.6, hy - 3.4], [hx - 0.6, hy - 1.8]], m.boneLit, m.edgeSoft, 0.35);
  ctx.fillStyle = m.fireLit;
  ctx.fillRect(hx + 0.7, hy - 0.3, 0.9, 0.6);

  // 高举过头蓄势投掷的修长轻木标枪（抬高至头顶上方净空，绝不压脸挡耳，枪杆纤细利落）
  const jx0 = throwing ? -6.4 : -5.0;
  const jy0 = throwing ? -16.6 : -14.8;
  const jx1 = throwing ? 9.2 : 7.8;
  const jy1 = throwing ? -19.8 : -20.8;
  const dx = jx1 - jx0;
  const dy = jy1 - jy0;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const gx = jx0 + dx * 0.34;
  const gy = jy0 + dy * 0.34;

  // 前伸平衡瞄准臂
  poly(ctx, [[1.0 + lean, -11.0], [2.2 + lean, -10.6], [4.4, -12.0], [3.6, -12.8]], m.gobMid, m.edge, 0.44);

  // 投矛臂 + 标枪（蓄力后拉 -> 挥臂投出 -> 脱手）
  ctx.save();
  const cast = (j?.release ?? 0) * 0.85 - (j?.pull ?? 0) * 0.45;
  if (cast) settle(ctx, -0.8 + lean, -11.0, cast);
  if (!j?.empty) {
    strokeSeg(ctx, jx0, jy0, jx1, jy1, m.edge, 1.28);
    strokeSeg(ctx, jx0, jy0, jx1, jy1, m.woodLit, 0.68);
    // 细锐骨石尖矛头（修长锋利，避免粗笨铅笔感）
    poly(ctx, [
      [jx1 - ux * 0.2, jy1 - uy * 0.2],
      [jx1 + ux * 0.8 - nx * 0.62, jy1 + uy * 0.8 - ny * 0.62],
      [jx1 + ux * 3.4, jy1 + uy * 3.4],
      [jx1 + ux * 0.8 + nx * 0.62, jy1 + uy * 0.8 + ny * 0.62],
    ], m.boneLit, m.edge, 0.42);
    // 枪尾小阵营稳定羽饰
    poly(ctx, [
      [jx0 + ux * 0.6, jy0 + uy * 0.6],
      [jx0 - ux * 1.4 - nx * 0.9, jy0 - uy * 1.4 - ny * 0.9],
      [jx0 - ux * 0.4, jy0 - uy * 0.4],
      [jx0 - ux * 1.4 + nx * 0.9, jy0 - uy * 1.4 + ny * 0.9],
    ], pal.lit, m.edgeSoft, 0.34);
  }
  poly(ctx, [[-1.6 + lean, -11.2], [-0.2 + lean, -11.0], [gx + 0.6, gy + 0.6], [gx - 0.7, gy - 0.2]], m.gobLit, m.edge, 0.46);
  ctx.beginPath();
  ctx.arc(gx, gy, 0.85, 0, Math.PI * 2);
  ctx.fillStyle = m.gobLit;
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

function paintGoblinSpearthrower(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  ctx.save();
  ctx.translate(-4.2, -2.8);
  reactRank(ctx, opts, true);
  ctx.scale(0.92, 0.92);
  drawGoblinThrowerBody(ctx, pal, m, false, opts, opts.march?.back, opts.pose?.joints?.back);
  ctx.restore();

  ctx.save();
  ctx.translate(3.5, 1.6);
  reactRank(ctx, opts, false);
  ctx.scale(0.98, 0.98);
  drawGoblinThrowerBody(ctx, pal, m, true, opts, opts.march?.front, opts.pose?.joints?.front);
  ctx.restore();

  ctx.restore();
}

/* =========================================================================
   3. 蝙蝠（poison-bat · 35 金 · 飞行 / 3 连击）
   三只错落掠空小型暗褐蝙蝠群：严格 3/4 透视对称成对翼膜，轻盈无甲，
   为高阶鹰身女妖/石像鬼/吸血鬼/龙骑兵保留充足体量阶梯。
   ========================================================================= */
function drawSingleBat(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyEra1Mat,
  flap: 'high' | 'mid',
  wingBeat = 0,
): void {
  // 严格对称的双翼参数（高扬 / 平掠两种同向振翅，动态叠加对称上下扑动）
  const liftY = (flap === 'high' ? -5.8 : -3.2) + wingBeat * 2.8;
  const tipY = (flap === 'high' ? -4.2 : -1.4) + wingBeat * 3.8;

  // 1. 远侧右翼（3/4 透视略偏右上、色阶略沉）
  ctx.beginPath();
  ctx.moveTo(0.8, -0.8);
  ctx.lineTo(3.2, liftY - 0.8);
  ctx.quadraticCurveTo(6.2, liftY - 0.2, 8.2, tipY - 0.6);
  ctx.quadraticCurveTo(6.2, tipY + 1.4, 5.4, tipY + 2.4);
  ctx.quadraticCurveTo(3.4, tipY + 2.2, 1.0, 0.5);
  ctx.closePath();
  ctx.fillStyle = m.batWingShade;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.44;
  ctx.stroke();

  // 2. 毛茸茸小巧蝙蝠躯干 + 尖耳头颅
  ctx.beginPath();
  ctx.ellipse(0, 0, 2.3, 1.7, -0.15, 0, Math.PI * 2);
  ctx.fillStyle = m.batBody;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.46;
  ctx.stroke();
  // 胸腹受光面 + 克制阵营绒毛标识带（不抢戏，1x 下清晰辨敌我）
  ctx.beginPath();
  ctx.ellipse(0.4, -0.2, 1.3, 1.0, -0.15, 0, Math.PI * 2);
  ctx.fillStyle = pal.mid;
  ctx.fill();
  // 尖耳与细小吻部
  poly(ctx, [[1.0, -1.1], [1.4, -3.2], [2.2, -1.2]], m.batBodyLit, m.edge, 0.36);
  poly(ctx, [[1.8, -0.9], [2.8, -2.8], [2.9, -0.8]], m.batBody, m.edge, 0.36);
  poly(ctx, [[1.5, -1.1], [3.5, -0.3], [2.4, 0.8], [1.2, 0.5]], m.batBodyLit, m.edge, 0.4);
  // 亮眼点
  ctx.fillStyle = m.fireLit;
  ctx.fillRect(2.1, -0.5, 0.65, 0.5);

  // 3. 近侧左翼（与远侧翼严格同向对称，顺 3/4 透视位于左下方前景、受光更清）
  const wingGrad = ctx.createLinearGradient(-8.4, liftY, -0.4, 1.0);
  wingGrad.addColorStop(0, m.batWingLit);
  wingGrad.addColorStop(0.55, m.batWingMid);
  wingGrad.addColorStop(1, m.batWingShade);

  ctx.beginPath();
  ctx.moveTo(-0.8, -0.2);
  ctx.lineTo(-3.6, liftY + 0.4);
  ctx.quadraticCurveTo(-6.8, liftY + 0.9, -9.0, tipY + 0.8);
  ctx.quadraticCurveTo(-6.6, tipY + 2.8, -5.8, tipY + 3.8);
  ctx.quadraticCurveTo(-3.6, tipY + 3.5, -1.2, 1.1);
  ctx.closePath();
  ctx.fillStyle = wingGrad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.46;
  ctx.stroke();

  // 近翼前缘细微阵营翼饰高光线 & 翼骨筋
  strokeSeg(ctx, -0.9, -0.2, -3.6, liftY + 0.4, pal.lit, 0.65);
  strokeSeg(ctx, -3.6, liftY + 0.4, -8.7, tipY + 0.8, m.batBodyLit, 0.55);
  strokeSeg(ctx, -3.6, liftY + 0.4, -5.7, tipY + 3.6, m.batWingShade, 0.45);
}

function paintPoisonBat(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 地面三点错落柔和飞影（落于正下方地格 y = +10.2）
  const sy = opts.airborne ? 10.2 : 0.8;
  const a = opts.airborne ? 0.2 : 0.3;
  drawGroundShadow(ctx, -4.6, sy - 0.8, 3.6, 1.3, a);
  drawGroundShadow(ctx, 4.4, sy - 0.3, 3.8, 1.4, a);
  drawGroundShadow(ctx, 0.2, sy + 1.2, 4.4, 1.6, a * 1.15);

  const animated = Boolean(opts.idle || opts.march || opts.combat);
  const p0 = animated ? flapPhase(opts, 9.5, 0) : 0;
  const p1 = animated ? flapPhase(opts, 9.5, 2.1) : 0;
  const p2 = animated ? flapPhase(opts, 9.5, 4.2) : 0;
  const dive = (opts.pose?.joints?.front.strike ?? 0) * 0.28;

  // 后左上小蝠
  ctx.save();
  ctx.translate(-5.4, -18.8 + (animated ? Math.sin(p0) * 1.1 : 0));
  if (dive) ctx.rotate(dive);
  ctx.scale(0.84, 0.84);
  drawSingleBat(ctx, pal, m, 'high', animated ? Math.sin(p0) : 0);
  ctx.restore();

  // 右上僚机蝠
  ctx.save();
  ctx.translate(4.8, -16.2 + (animated ? Math.sin(p1) * 1.1 : 0));
  if (dive) ctx.rotate(dive);
  ctx.scale(0.88, 0.88);
  drawSingleBat(ctx, pal, m, 'mid', animated ? Math.sin(p1) : 0);
  ctx.restore();

  // 前中领头蝠
  ctx.save();
  ctx.translate(-0.2, -10.8 + (animated ? Math.sin(p2) * 1.2 : 0));
  if (dive) ctx.rotate(dive);
  ctx.scale(1.02, 1.02);
  drawSingleBat(ctx, pal, m, 'high', animated ? Math.sin(p2) : 0);
  ctx.restore();

  ctx.restore();
}

/* =========================================================================
   4. 僵尸（zombie · 45 金 · 血 42 / 甲 3 / 移 1 / 盾墙 / 怕火）
   双人蹒跚重肉盾：苍白灰绿腐肤 + 破烂阵营殓布 + 腐朽裂木盾板（零华丽死灵发光特效）
   ========================================================================= */
function drawZombieBody(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyEra1Mat,
  front: boolean,
  opts: AngledUnitPaintOpts,
  step?: Step,
  j?: LimbPose,
): void {
  drawGroundShadow(ctx, 1.6, 0.6, 4.8, 1.9);

  // 沉重僵直双腿
  if (step?.weight) {
    walkingLegs(ctx, step, m.edge, m.clothMid, m.clothShade, m.hideDark, 7.6);
  } else {
    poly(ctx, [[-2.4, -7.8], [-0.5, -7.8], [-1.4, -0.4], [-3.0, -0.5]], m.clothShade, m.edge, 0.54);
    poly(ctx, [[0.1, -7.8], [2.1, -7.6], [2.4, -0.2], [0.6, -0.2]], m.clothMid, m.edge, 0.54);
    poly(ctx, [[-3.1, -0.6], [-1.1, -0.5], [-1.0, 0.5], [-3.2, 0.5]], m.hideDark);
    poly(ctx, [[0.5, -0.4], [2.7, -0.3], [2.9, 0.7], [0.5, 0.7]], m.hideDark);
  }

  ctx.save();
  breathe(ctx, opts.idle, !front);
  if (j?.lean) settle(ctx, 0, -8.8, j.lean);

  // 驼背前倾躯干 + 破损锯齿阵营殓布（显出腐朽与破败感，彻底区别于规整活人步兵）
  const lean = front ? 1.5 : 1.1;
  // 锯齿状撕裂下摆
  poly(ctx, [
    [-2.9, -9.8], [2.8, -9.6], [3.1, -6.0], [1.6, -7.2], [0.2, -5.6], [-1.3, -7.0], [-3.0, -5.8],
  ], pal.shade, m.edge, 0.54);
  // 弓背上身（略显驼背前压）
  poly(ctx, [
    [-3.3 + lean, -15.0], [-0.4 + lean, -15.8], [2.5 + lean, -14.6], [2.6, -9.4], [-2.8, -9.6],
  ], m.clothShade, m.edge, 0.58);
  // 破损阵营布袍块面（肩头撕裂露出苍白腐肉）
  poly(ctx, [
    [-2.5 + lean, -14.6], [1.6 + lean, -14.4], [2.0, -9.0], [0.4, -9.8], [-1.2, -8.8], [-2.4, -9.4],
  ], pal.mid);
  poly(ctx, [
    [-2.4 + lean, -14.5], [0.0 + lean, -14.5], [-0.2, -9.2], [-2.3, -9.5],
  ], pal.lit);
  // 撕破肩口露出的苍白灰绿腐肩与肋骨痕
  poly(ctx, [[-3.1 + lean, -14.9], [-1.4 + lean, -15.3], [-1.4 + lean, -13.4], [-3.0 + lean, -13.6]], m.zombLit);
  strokeSeg(ctx, -0.8 + lean, -12.6, 0.6 + lean, -12.5, m.boneMid, 0.5);
  strokeSeg(ctx, -0.7 + lean, -11.5, 0.5 + lean, -11.4, m.boneMid, 0.5);
  // 麻绳腰带
  poly(ctx, [[-2.8, -10.2], [2.7, -9.9], [2.7, -9.1], [-2.8, -9.4]], m.woodDark);

  // 实心前探驼背颈 + 微微歪斜的椭圆形腐面头颅（柔和轮廓，去掉方盒感）
  const hx = lean + 0.9;
  const hy = -16.8;
  poly(ctx, [[hx - 1.5, -15.4], [hx + 0.8, -15.2], [hx + 0.5, -13.8], [hx - 1.6, -14.1]], m.zombShade);
  poly(ctx, [
    [hx - 1.6, hy - 1.5], [hx + 0.6, hy - 2.0], [hx + 1.8, hy - 0.8],
    [hx + 1.9, hy + 0.9], [hx + 0.8, hy + 2.0], [hx - 1.0, hy + 1.8], [hx - 1.9, hy + 0.4],
  ], m.zombLit, m.edge, 0.54);
  poly(ctx, [[hx + 0.1, hy - 1.7], [hx + 1.6, hy - 0.8], [hx + 1.7, hy + 0.9], [hx + 0.7, hy + 1.8], [hx - 0.1, hy + 1.7]], m.zombShade);
  // 稀疏凌乱发绺与深凹黑眼窝 + 歪嘴
  poly(ctx, [[hx - 1.9, hy - 0.7], [hx - 1.3, hy - 2.2], [hx + 0.9, hy - 2.2], [hx + 1.4, hy - 1.3], [hx - 0.6, hy - 1.1]], m.rustDark);
  ctx.fillStyle = m.edge;
  ctx.fillRect(hx + 0.35, hy - 0.5, 0.9, 0.7);
  strokeSeg(ctx, hx + 0.4, hy + 0.8, hx + 1.4, hy + 0.6, m.edge, 0.55);

  // 经典蹒跚平伸双僵臂（后排僵尸双臂前伸抓挠，一眼认出丧尸剪影！）
  ctx.save();
  const slam = (j?.strike ?? 0) * 0.55 - (j?.load ?? 0) * 0.32;
  if (slam) settle(ctx, 1.4 + lean, -13.6, slam);
  if (!front) {
    // 远侧平伸僵臂
    poly(ctx, [[1.6 + lean, -14.4], [2.6 + lean, -13.9], [6.6, -13.8], [6.3, -12.8], [1.4 + lean, -13.3]], m.zombShade, m.edge, 0.48);
  }
  // 近侧平伸僵臂
  poly(ctx, [[1.0 + lean, -14.1], [2.2 + lean, -13.7], [6.2, -12.4], [5.7, -11.3], [0.8 + lean, -12.9]], m.zombLit, m.edge, 0.48);

  // 标志性「腐朽裂木盾板」（呼应甲 3 + 盾墙 + 怕火，原始木条与锈铁箍拼成）
  if (front) {
    poly(ctx, [
      [1.8, -15.4], [5.8, -15.0], [5.5, -7.4], [3.6, -6.2], [1.4, -7.8],
    ], m.woodMid, m.edge, 0.58);
    poly(ctx, [
      [2.0, -15.2], [3.8, -15.0], [3.6, -6.6], [1.6, -7.9],
    ], m.woodLit);
    // 木板拼缝与锈铁横条
    strokeSeg(ctx, 3.7, -14.8, 3.6, -6.7, m.woodDark, 0.55);
    poly(ctx, [[1.8, -13.2], [5.7, -12.9], [5.6, -12.0], [1.7, -12.3]], m.rustMid, m.edgeSoft, 0.38);
    poly(ctx, [[1.6, -9.2], [5.5, -9.0], [5.4, -8.2], [1.5, -8.4]], m.rustDark, m.edgeSoft, 0.38);
    // 盾面残破阵营漆纹
    poly(ctx, [[2.6, -11.7], [4.7, -11.5], [4.5, -9.5], [2.5, -9.7]], pal.mid);
  }
  ctx.restore();
  ctx.restore();
}

function paintZombie(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  ctx.save();
  ctx.translate(-3.8, -2.6);
  reactRank(ctx, opts, true);
  ctx.scale(0.95, 0.95);
  drawZombieBody(ctx, pal, m, false, opts, opts.march?.back, opts.pose?.joints?.back);
  ctx.restore();

  ctx.save();
  ctx.translate(3.0, 1.5);
  reactRank(ctx, opts, false);
  ctx.scale(1.02, 1.02);
  drawZombieBody(ctx, pal, m, true, opts, opts.march?.front, opts.pose?.joints?.front);
  ctx.restore();

  ctx.restore();
}

/* =========================================================================
   5. 蛇人（serpent-man · 72 金 · 血 23 / 甲 8 / 淬毒）
   单体青铜重鳞眼镜蛇战士：粗壮盘绕厚鳞蛇尾 + 青铜胸甲与小圆盾 + 淬毒青铜曲刃弯刀
   ========================================================================= */
function paintSerpentMan(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.2, 0.8, 8.8, 3.4);
  const j = opts.pose?.joints?.front;
  const slither = opts.march ? Math.sin(opts.march.front.phase) * opts.march.front.weight * 0.08 : 0;

  // 1. 粗壮盘绕的厚鳞蛇尾（坚实稳重，呼应 8 甲硬壳）
  const tailGrad = ctx.createLinearGradient(-8.5, -5.0, 6.5, 1.0);
  tailGrad.addColorStop(0, m.serpLit);
  tailGrad.addColorStop(0.5, m.serpMid);
  tailGrad.addColorStop(1, m.serpShade);

  // 后盘尾段
  ctx.save();
  if (slither) ctx.scale(1 + slither, 1 - slither * 0.5);
  ctx.beginPath();
  ctx.moveTo(-2.0, -8.6);
  ctx.quadraticCurveTo(-8.8, -7.2, -9.2, -2.6);
  ctx.quadraticCurveTo(-9.4, 1.2, -2.2, 1.6);
  ctx.quadraticCurveTo(4.6, 1.8, 6.8, -0.4);
  ctx.quadraticCurveTo(8.2, -2.0, 5.2, -2.8);
  ctx.quadraticCurveTo(1.8, -1.6, -2.4, -1.6);
  ctx.quadraticCurveTo(-5.8, -1.8, -5.2, -4.4);
  ctx.quadraticCurveTo(-4.6, -6.2, 1.8, -6.8);
  ctx.closePath();
  ctx.fillStyle = tailGrad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.62;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 蛇尾暖骨腹鳞横节
  ctx.beginPath();
  ctx.moveTo(-6.2, -0.4);
  ctx.quadraticCurveTo(-1.0, 1.2, 5.6, -0.4);
  ctx.strokeStyle = m.serpBelly;
  ctx.lineWidth = 1.45;
  ctx.lineCap = 'round';
  ctx.stroke();
  strokeSeg(ctx, -4.4, -0.2, -4.0, 1.0, m.serpShade, 0.48);
  strokeSeg(ctx, -1.6, 0.2, -1.4, 1.4, m.serpShade, 0.48);
  strokeSeg(ctx, 1.4, 0.2, 1.6, 1.3, m.serpShade, 0.48);
  strokeSeg(ctx, 4.0, -0.2, 4.3, 0.7, m.serpShade, 0.45);
  ctx.restore();

  ctx.save();
  breathe(ctx, opts.idle, false);
  if (j?.lean) settle(ctx, 0, -9.5, j.lean);

  // 蛇尾腰部厚实垂摆与阵营缠腰布
  poly(ctx, [[-3.4, -10.8], [3.0, -10.6], [3.6, -5.8], [-3.2, -6.0]], m.serpMid, m.edge, 0.6);
  poly(ctx, [[-3.2, -10.6], [0.2, -10.5], [0.0, -6.0], [-3.0, -6.1]], m.serpLit);
  poly(ctx, [[-3.5, -10.4], [3.2, -10.2], [3.4, -7.2], [1.2, -5.4], [-1.2, -5.6], [-3.4, -7.4]], pal.mid, m.edge, 0.52);
  poly(ctx, [[-3.3, -10.2], [-0.1, -10.1], [-0.2, -5.7], [-3.2, -7.4]], pal.lit);
  // 锤打青铜腰带
  poly(ctx, [[-3.6, -11.0], [3.3, -10.8], [3.3, -9.8], [-3.6, -10.0]], m.bronzeMid, m.edge, 0.46);
  poly(ctx, [[-1.0, -11.0], [1.1, -10.9], [1.1, -9.8], [-1.0, -9.9]], m.bronzeLit);

  // 2. 厚鳞上身 + 时代 1 锤打青铜护胸与肩片（明确 8 甲防御感，严格留在青铜质感）
  const chestGrad = ctx.createLinearGradient(-3.6, -17.6, 3.6, -10.6);
  chestGrad.addColorStop(0, m.bronzeLit);
  chestGrad.addColorStop(0.55, m.bronzeMid);
  chestGrad.addColorStop(1, m.bronzeShade);

  poly(ctx, [[-3.6, -17.4], [3.4, -17.2], [3.1, -10.6], [-3.3, -10.8]], m.serpMid, m.edge, 0.6);
  // 青铜护心鳞片胸甲
  poly(ctx, [[-3.3, -17.2], [3.1, -17.0], [2.6, -12.0], [-2.8, -12.2]], chestGrad, m.edge, 0.54);
  strokeSeg(ctx, -2.8, -15.2, 2.7, -15.0, m.bronzeShade, 0.5);
  strokeSeg(ctx, -2.6, -13.6, 2.5, -13.4, m.bronzeShade, 0.5);
  // 阵营胸章条
  poly(ctx, [[-1.1, -16.8], [1.1, -16.7], [0.9, -12.2], [-1.0, -12.3]], pal.mid);
  poly(ctx, [[-1.0, -16.7], [0.0, -16.7], [-0.1, -12.3], [-0.9, -12.3]], pal.lit);

  // 3. 眼镜蛇宽阔颈兜 + 实心鳞颈 + 凶悍蛇首（完全无浮空颈隙）
  // 标志性眼镜蛇外张颈兜（两侧饰阵营斑纹与青铜箍）
  poly(ctx, [
    [-4.4, -17.6], [-3.8, -21.0], [-0.4, -22.2], [2.6, -21.0], [3.2, -17.4], [0.0, -16.6],
  ], m.serpShade, m.edge, 0.56);
  poly(ctx, [
    [-3.8, -17.8], [-3.3, -20.6], [-0.5, -21.6], [0.0, -17.0],
  ], m.serpLit);
  // 颈兜阵营竖纹
  poly(ctx, [[-3.3, -18.2], [-2.8, -20.2], [-1.8, -20.4], [-2.2, -18.0]], pal.lit);
  poly(ctx, [[1.4, -18.0], [1.9, -20.2], [2.7, -19.8], [2.3, -17.8]], pal.mid);

  // 蛇头与前探吻部
  poly(ctx, [
    [-1.6, -21.8], [1.2, -22.2], [3.8, -20.4], [3.4, -19.2], [0.8, -19.0], [-1.6, -19.6],
  ], m.serpLit, m.edge, 0.54);
  poly(ctx, [[0.6, -21.9], [3.6, -20.4], [3.3, -19.4], [0.8, -19.3]], m.serpMid);
  // 青铜蛇冠额箍
  poly(ctx, [[-1.4, -21.6], [1.2, -22.1], [1.8, -21.2], [-1.2, -20.8]], m.bronzeLit, m.edgeSoft, 0.4);
  // 锐利琥珀蛇眼与分叉细舌
  ctx.fillStyle = m.fireLit;
  ctx.fillRect(1.2, -20.8, 1.0, 0.65);
  strokeSeg(ctx, 3.6, -19.7, 5.1, -19.3, pal.lit, 0.45);

  // 4. 远侧手臂与淬毒青铜曲刃镰剑（Khopesh，刃缘微泛翠绿毒液珠）
  ctx.save();
  const slash = (j?.strike ?? 0) * 1.15 - (j?.load ?? 0) * 0.62;
  if (slash) settle(ctx, 3.4, -16.2, slash);
  poly(ctx, [[2.6, -16.8], [4.2, -16.2], [6.4, -13.6], [5.0, -12.6], [2.4, -15.2]], m.serpMid, m.edge, 0.5);
  // 曲刃青铜弯刀
  strokeSeg(ctx, 4.8, -12.2, 6.2, -13.8, m.woodDark, 1.35);
  ctx.beginPath();
  ctx.moveTo(5.8, -13.6);
  ctx.lineTo(7.4, -15.8);
  ctx.quadraticCurveTo(10.6, -18.6, 8.8, -22.4);
  ctx.quadraticCurveTo(12.2, -19.2, 9.2, -15.2);
  ctx.lineTo(6.9, -13.0);
  ctx.closePath();
  ctx.fillStyle = m.bronzeLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.52;
  ctx.stroke();
  // 刀锋淬毒微绿刃边 + 一滴毒珠（精准点题 `poison-hit`）
  ctx.beginPath();
  ctx.moveTo(8.8, -15.6);
  ctx.quadraticCurveTo(11.6, -18.8, 9.0, -22.0);
  ctx.strokeStyle = m.venom;
  ctx.lineWidth = 0.85;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(10.5, -18.2, 0.75, 0, Math.PI * 2);
  ctx.fillStyle = m.venom;
  ctx.fill();
  magicGlow(ctx, opts, 10.5, -18.2, 1.8, m.herbGlow, 0.9);
  ctx.restore();

  // 5. 近侧厚重青铜圆龟甲盾（强化 8 甲重防剪影）
  poly(ctx, [[-4.0, -16.8], [-2.4, -16.6], [-2.2, -12.4], [-3.8, -12.6]], m.serpLit, m.edge, 0.48);
  ctx.beginPath();
  ctx.ellipse(-2.8, -12.8, 3.6, 4.6, -0.08, 0, Math.PI * 2);
  ctx.fillStyle = m.bronzeMid;
  ctx.fill();
  ctx.strokeStyle = m.bronzeLit;
  ctx.lineWidth = 1.05;
  ctx.stroke();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-2.8, -12.8, 2.3, 3.1, -0.08, 0, Math.PI * 2);
  ctx.fillStyle = pal.mid;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-2.8, -12.8, 1.0, 0, Math.PI * 2);
  ctx.fillStyle = m.bronzeLit;
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   6. 兽人萨满（orc-shaman · 95 金 · 血 40 / 射程 3 / 治疗光环）
   单体宽肩原始部落萨满：厚重兽皮斗篷 + 骨珠项链 + 兽角颅骨原木图腾杖（克制淡青草药微光）
   ========================================================================= */
function paintOrcShaman(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.6, 0.7, 7.0, 2.8);
  const step = opts.march?.front;
  const j = opts.pose?.joints?.front;

  // 1. 粗壮稳健兽人双腿与毛皮裹胫
  if (step?.weight) {
    walkingLegs(ctx, step, m.edge, m.orcMid, m.orcShade, m.hideDark, 8.0);
  } else {
    poly(ctx, [[-3.4, -8.2], [-0.8, -8.2], [-1.8, -0.6], [-4.2, -0.8]], m.orcShade, m.edge, 0.56);
    poly(ctx, [[0.4, -8.2], [3.0, -8.0], [3.6, -0.4], [1.2, -0.4]], m.orcMid, m.edge, 0.56);
    poly(ctx, [[-4.3, -3.6], [-1.5, -3.4], [-1.6, 0.4], [-4.5, 0.3]], m.hideDark, m.edge, 0.5);
    poly(ctx, [[1.0, -3.5], [3.6, -3.3], [3.9, 0.6], [1.0, 0.6]], m.hideMid, m.edge, 0.5);
  }

  ctx.save();
  breathe(ctx, opts.idle, false);
  if (j?.lean) settle(ctx, 0, -9.5, j.lean);

  // 2. 部落阵营围裙腰布 + 宽厚兽人躯干
  poly(ctx, [[-4.0, -10.2], [3.8, -10.0], [4.4, -5.2], [-4.2, -5.6]], pal.mid, m.edge, 0.58);
  poly(ctx, [[-3.8, -10.0], [0.2, -9.9], [0.0, -5.5], [-4.0, -5.7]], pal.lit);
  poly(ctx, [[1.4, -9.9], [3.6, -9.8], [4.1, -5.4], [1.6, -5.5]], pal.shade);
  // 宽阔兽人上身（赤膊肌肉 + 粗厚兽皮披肩）
  poly(ctx, [[-4.2, -17.2], [4.0, -16.8], [3.8, -9.8], [-3.9, -10.0]], m.orcMid, m.edge, 0.62);
  poly(ctx, [[-4.0, -17.0], [0.4, -16.9], [0.2, -10.0], [-3.7, -10.1]], m.orcLit);
  // 粗犷灰褐兽皮披肩（从肩部垂至背腰）
  poly(ctx, [
    [-4.8, -17.4], [4.4, -17.0], [5.0, -13.6], [2.6, -12.6], [-2.8, -12.8], [-5.2, -14.0],
  ], m.hideMid, m.edge, 0.58);
  poly(ctx, [
    [-4.6, -17.2], [0.4, -17.1], [0.2, -12.8], [-4.8, -14.0],
  ], m.hideLit);
  // 骨牙项链 + 阵营皮腰带
  for (let i = -2; i <= 2; i++) {
    poly(ctx, [[i * 1.15 - 0.3, -14.6], [i * 1.15 + 0.3, -14.6], [i * 1.15, -13.2]], m.boneLit);
  }
  poly(ctx, [[-4.1, -10.6], [3.9, -10.4], [3.9, -9.3], [-4.1, -9.5]], m.hideDark, m.edge, 0.45);
  poly(ctx, [[-1.0, -10.7], [1.0, -10.6], [1.0, -9.2], [-1.0, -9.3]], m.boneMid, m.edgeSoft, 0.38);

  // 3. 粗实斜方肌脖颈 + 獠牙兽人头颅 + 部落狼头皮帽（零浮空）
  const hx = 0.2;
  const hy = -19.0;
  poly(ctx, [[-2.0, -17.6], [2.2, -17.4], [2.6, -15.8], [-2.4, -16.0]], m.orcShade);
  // 方正下颚兽人面庞
  poly(ctx, [
    [hx - 2.3, hy - 1.6], [hx + 2.2, hy - 1.6], [hx + 2.6, hy + 0.8],
    [hx + 1.5, hy + 2.3], [hx - 1.5, hy + 2.3], [hx - 2.4, hy + 0.7],
  ], m.orcLit, m.edge, 0.58);
  poly(ctx, [[hx + 0.3, hy - 1.4], [hx + 2.0, hy - 1.4], [hx + 2.4, hy + 0.8], [hx + 1.4, hy + 2.1], [hx + 0.2, hy + 2.1]], m.orcShade);
  // 两枚上翘白獠牙
  poly(ctx, [[hx - 0.8, hy + 1.6], [hx - 1.2, hy + 0.3], [hx - 0.2, hy + 1.4]], m.boneLit);
  poly(ctx, [[hx + 1.1, hy + 1.6], [hx + 1.6, hy + 0.3], [hx + 0.6, hy + 1.4]], m.boneLit);
  // 兽皮风帽与阵营头带 + 一对小骨角饰
  poly(ctx, [
    [hx - 2.8, hy - 0.8], [hx - 2.2, hy - 3.2], [hx + 0.3, hy - 3.6], [hx + 2.5, hy - 2.6], [hx + 2.4, hy - 0.9],
  ], m.hideDark, m.edge, 0.54);
  poly(ctx, [[hx - 2.5, hy - 1.4], [hx + 2.4, hy - 1.4], [hx + 2.4, hy - 0.5], [hx - 2.5, hy - 0.5]], pal.lit);
  poly(ctx, [[hx - 2.1, hy - 2.4], [hx - 4.0, hy - 4.4], [hx - 1.2, hy - 3.1]], m.boneLit, m.edge, 0.42);
  poly(ctx, [[hx + 1.8, hy - 2.4], [hx + 3.6, hy - 4.4], [hx + 1.0, hy - 3.0]], m.boneMid, m.edge, 0.42);

  // 4. 原始盘结原木图腾杖（顶端小兽颅骨 + 垂挂阵营布条 + 克制草药治疗微光）
  ctx.save();
  const cast = (j?.release ?? 0) * 0.48 - (j?.pull ?? 0) * 0.28;
  if (cast) settle(ctx, 5.4, -12.4, cast);
  const sx = 6.2;
  strokeSeg(ctx, sx - 0.6, 0.4, sx + 0.4, -22.2, m.edge, 2.35);
  strokeSeg(ctx, sx - 0.6, 0.4, sx + 0.4, -22.2, m.woodMid, 1.4);
  strokeSeg(ctx, sx - 0.4, 0.2, sx + 0.2, -22.0, m.woodLit, 0.5);
  // 杖顶阵营图腾飘带
  poly(ctx, flutter(opts.idle, [[sx + 0.2, -19.8], [sx - 2.2, -16.8], [sx - 1.0, -16.2], [sx + 0.6, -18.8]], true), pal.mid, m.edgeSoft, 0.38);
  poly(ctx, flutter(opts.idle, [[sx + 0.4, -19.6], [sx + 2.8, -16.4], [sx + 1.8, -15.8], [sx + 0.1, -18.6]], true), pal.lit, m.edgeSoft, 0.38);
  // 极其克制的青绿治疗草药微晕（不抢高阶法师风头）
  ctx.beginPath();
  ctx.arc(sx + 0.4, -22.8, 3.3, 0, Math.PI * 2);
  ctx.fillStyle = m.herbGlow;
  ctx.fill();
  magicGlow(ctx, opts, sx + 0.4, -22.8, 4.2, m.herbGlow, 0.3);
  // 杖顶雕刻角兽小颅骨
  poly(ctx, [
    [sx - 1.2, -23.8], [sx + 2.0, -23.8], [sx + 1.5, -21.4], [sx - 0.7, -21.4],
  ], m.boneLit, m.edge, 0.48);
  poly(ctx, [[sx - 1.1, -23.5], [sx - 3.4, -25.6], [sx - 0.4, -24.0]], m.boneMid, m.edge, 0.4);
  poly(ctx, [[sx + 1.8, -23.5], [sx + 4.1, -25.6], [sx + 1.2, -24.0]], m.boneLit, m.edge, 0.4);
  // 颅骨中一点淡绿草药晶珠
  ctx.beginPath();
  ctx.arc(sx + 0.4, -22.6, 0.85, 0, Math.PI * 2);
  ctx.fillStyle = m.venom;
  ctx.fill();

  // 5. 前臂与后臂（右手稳握图腾杖，左手托草药骨碗，双臂完整清晰）
  poly(ctx, [[3.0, -16.2], [4.6, -15.6], [6.4, -12.6], [5.0, -11.8], [2.8, -14.5]], m.orcLit, m.edge, 0.5);
  ctx.beginPath();
  ctx.arc(6.0, -12.4, 1.2, 0, Math.PI * 2);
  ctx.fillStyle = m.orcLit;
  ctx.fill();
  ctx.restore();
  poly(ctx, [[-4.4, -15.8], [-2.8, -15.4], [-5.2, -12.0], [-6.8, -12.8]], m.orcMid, m.edge, 0.5);
  ctx.beginPath();
  ctx.arc(-6.0, -12.4, 1.05, 0, Math.PI * 2);
  ctx.fillStyle = m.orcLit;
  ctx.fill();
  // 左手托着的草药骨碗与淡绿微晕
  ctx.beginPath();
  ctx.arc(-6.6, -13.6, 2.1, 0, Math.PI * 2);
  ctx.fillStyle = m.herbGlow;
  ctx.fill();
  magicGlow(ctx, opts, -6.6, -13.6, 2.8, m.herbGlow, 1.9);
  poly(ctx, [[-8.0, -13.2], [-5.2, -13.2], [-5.7, -11.8], [-7.5, -11.8]], m.boneLit, m.edge, 0.42);
  ctx.beginPath();
  ctx.arc(-6.6, -13.4, 0.75, 0, Math.PI * 2);
  ctx.fillStyle = m.venom;
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   7. 哥布林战营（goblin-warcamp · 160 金 · 建筑 · 自动召唤哥布林小兵）
   时代 1 原始部落木栅营地：尖头木栅半围 + 拼接兽皮帐篷 + 歪斜图腾锯齿阵营战旗 + 营火矛架
   ========================================================================= */
function paintGoblinWarcamp(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 1. 泥土踩实营地基座与阴影
  drawGroundShadow(ctx, 1.0, 1.2, 13.4, 5.8, 0.34);
  ctx.beginPath();
  ctx.ellipse(0, 0.6, 12.6, 5.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.hideDark;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-0.4, 0.3, 10.6, 4.1, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.hideMid;
  ctx.fill();

  // 2. 后排削尖原木防御栅栏（7 根高低错落的粗木桩）
  const backStakes: ReadonlyArray<readonly [number, number, number]> = [
    [-10.6, -1.6, 9.2],
    [-8.4, -3.2, 10.4],
    [-6.0, -4.4, 11.2],
    [5.8, -4.4, 10.8],
    [8.2, -3.2, 10.0],
    [10.4, -1.6, 8.8],
  ];
  for (const [sx, sy, h] of backStakes) {
    poly(ctx, [
      [sx - 1.0, sy], [sx + 1.0, sy], [sx + 0.9, sy - h + 2.2], [sx, sy - h], [sx - 0.9, sy - h + 2.2],
    ], m.woodMid, m.edge, 0.48);
    poly(ctx, [[sx - 0.9, sy], [sx, sy], [sx, sy - h + 0.4], [sx - 0.85, sy - h + 2.2]], m.woodLit);
  }
  // 栅栏横向绑绳木梁
  strokeSeg(ctx, -10.8, -5.2, -5.6, -7.8, m.woodDark, 1.3);
  strokeSeg(ctx, 5.4, -7.8, 10.6, -5.2, m.woodDark, 1.3);

  // 3. 标志性歪斜部落战旗杆 + 锯齿阵营战旗（立于帐后左上，1x 一眼辨阵营与建筑身份）
  strokeSeg(ctx, -6.2, -2.0, -7.6, -24.4, m.edge, 2.3);
  strokeSeg(ctx, -6.2, -2.0, -7.6, -24.4, m.woodMid, 1.3);
  strokeSeg(ctx, -9.8, -21.2, -4.8, -22.2, m.woodLit, 1.15);
  // 锯齿状撕裂阵营旗面
  poly(ctx, flutter(opts.idle, [
    [-7.4, -22.0], [1.4, -23.0], [-0.4, -20.2], [1.8, -18.0], [-7.0, -17.0],
  ]), pal.mid, m.edge, 0.52);
  poly(ctx, flutter(opts.idle, [
    [-7.2, -21.8], [-2.2, -22.3], [-2.8, -17.6], [-6.9, -17.2],
  ]), pal.lit);
  // 旗杆顶兽骨挂饰
  poly(ctx, [[-8.6, -24.6], [-6.6, -24.6], [-7.0, -22.8], [-8.2, -22.8]], m.boneLit, m.edge, 0.42);
  poly(ctx, [[-8.5, -24.4], [-10.0, -25.8], [-7.8, -24.8]], m.boneMid);
  poly(ctx, [[-6.7, -24.4], [-5.2, -25.8], [-7.3, -24.8]], m.boneLit);

  // 4. 中央拼接兽皮哥布林战帐（不规则粗犷尖顶 + 交叉外伸原木撑杆 + 阵营皮布补丁）
  // 交叉顶部木撑杆
  strokeSeg(ctx, -1.6, -15.6, 2.6, -19.8, m.woodDark, 1.5);
  strokeSeg(ctx, 2.2, -15.4, -2.0, -19.6, m.woodLit, 1.35);

  const tentGrad = ctx.createLinearGradient(-8.0, -16.0, 8.0, 0.0);
  tentGrad.addColorStop(0, m.hideLit);
  tentGrad.addColorStop(0.55, m.hideMid);
  tentGrad.addColorStop(1, m.hideDark);

  poly(ctx, [
    [-8.6, 0.2], [-6.4, -9.6], [0.2, -17.4], [6.8, -9.4], [8.8, 0.2], [4.2, 2.2], [-4.4, 2.2],
  ], tentGrad, m.edge, 0.62);
  // 帐顶受光拼接兽皮补丁 & 阵营涂漆皮块
  poly(ctx, [[-6.0, -9.2], [0.1, -16.8], [-0.4, -8.8], [-6.6, -6.2]], m.clothLit);
  poly(ctx, [[-0.2, -16.6], [5.8, -9.2], [6.4, -5.8], [0.4, -8.6]], pal.mid, m.edgeSoft, 0.4);
  poly(ctx, [[-0.1, -16.2], [3.2, -12.0], [2.4, -8.0], [0.2, -8.7]], pal.lit);
  // 缝合线细节
  strokeSeg(ctx, -0.3, -16.8, -0.4, -8.8, m.woodDark, 0.55);

  // 敞开的暗黑帐门（暗示源源不断钻出哥布林小兵）
  poly(ctx, [[-2.6, 2.0], [-1.8, -7.0], [2.0, -6.8], [2.8, 2.0]], '#231b15', m.edge, 0.52);
  // 掀起的帐门皮帘（左右翻开）
  poly(ctx, [[-2.0, -7.0], [-4.8, -3.6], [-3.8, 1.8], [-2.5, 1.8]], pal.lit, m.edge, 0.45);
  poly(ctx, [[2.0, -6.8], [4.8, -3.4], [3.8, 1.8], [2.6, 1.8]], pal.shade, m.edge, 0.45);

  // 5. 营前原始武器矛架（右前）+ 小篝火堆（左前）
  // 左前小营火与石圈（火苗轻曳）
  ctx.beginPath();
  ctx.ellipse(-6.6, 2.4, 2.5, 1.1, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.rustDark;
  ctx.fill();
  const flicker = opts.idle ? Math.sin(opts.idle.wheel * 6.5) * 0.55 : 0;
  poly(ctx, [[-7.4, 2.2], [-6.6 + flicker * 0.4, -1.2 - flicker], [-5.7, 2.2]], m.fireMid);
  poly(ctx, [[-7.0, 2.1], [-6.5 - flicker * 0.3, 0.0 - flicker * 0.6], [-6.1, 2.1]], m.fireLit);
  magicGlow(ctx, opts, -6.6, 0.6, 3.0, 'rgba(244, 185, 75, 0.28)', 0.5);

  // 右前斜靠木矛架
  strokeSeg(ctx, 5.8, 2.4, 8.6, -5.8, m.woodLit, 1.0);
  strokeSeg(ctx, 7.2, 2.6, 9.6, -5.4, m.woodMid, 1.0);
  poly(ctx, [[8.4, -5.5], [9.2, -7.4], [9.0, -5.3]], m.boneLit);
  poly(ctx, [[9.4, -5.1], [10.3, -7.0], [10.0, -5.0]], m.boneLit);

  // 前侧矮木拒马桩
  poly(ctx, [[-11.2, 1.8], [-9.4, 1.8], [-9.6, -3.8], [-10.4, -5.4], [-11.0, -3.8]], m.woodLit, m.edge, 0.48);
  poly(ctx, [[9.4, 1.8], [11.2, 1.8], [11.0, -3.6], [10.2, -5.2], [9.6, -3.6]], m.woodMid, m.edge, 0.48);

  ctx.restore();
}

export const FANTASY_ERA1_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  'goblin-grunt': { paint: paintGoblinGrunt, ringRx: 9.8, ringRy: 4.2, barY: 4.4, hitTop: 22 },
  'goblin-spearthrower': { paint: paintGoblinSpearthrower, ringRx: 10.2, ringRy: 4.4, barY: 4.5, hitTop: 24 },
  'poison-bat': { paint: paintPoisonBat, ringRx: 10.6, ringRy: 4.4, barY: 3.4, hitTop: 26 },
  zombie: { paint: paintZombie, ringRx: 10.4, ringRy: 4.5, barY: 4.6, hitTop: 24 },
  'serpent-man': { paint: paintSerpentMan, ringRx: 11.4, ringRy: 4.9, barY: 5.0, hitTop: 27 },
  'orc-shaman': { paint: paintOrcShaman, ringRx: 11.2, ringRy: 4.8, barY: 5.0, hitTop: 28 },
  'goblin-warcamp': { paint: paintGoblinWarcamp, ringRx: 13.0, ringRy: 5.7, barY: 6.2, hitTop: 28 },
};
