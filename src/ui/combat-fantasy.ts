// 奇想扩展（Fantasy）全时代（时代 1~6）战斗动作定义与魔法/翅膀/软体辅助。
import { close, ranged, type JointMove } from './combat-joints.ts';
import type { AngledUnitPaintOpts } from './angled-units.ts';

export const fantasyMoves: JointMove[] = [
  // 奇想时代 1（7 个单位）
  close('goblin-grunt', 15, 0.96, 0.92),
  ranged('goblin-spearthrower', 'javelin', [12.5, -18.2], 1.02, 0.52, [4.0, -22.0]),
  close('poison-bat', 18, 0.88, 0.85),
  close('zombie', 13, 1.32, 1.15, 0.22),
  close('serpent-man', 17, 1.16, 1.06, 0.26),
  ranged('orc-shaman', 'bolt', [6.6, -22.8], 0.94, 0.48),
  ranged('goblin-warcamp', 'javelin', [8, -7], 0.62, 0.36),

  // 奇想时代 2A（10 个战斗单位；earth-wall 为纯防御工事）
  close('swordsman', 16, 1.12, 1.04, 0.24),
  close('elite-cavalry', 22, 1.16, 1.08, 0.3),
  ranged('ranger', 'arrow', [9.2, -13.1], 1.12, 0.64, [1.8, -16.6]),
  ranged('priest', 'bolt', [5.9, -22.6], 0.86, 0.46),
  close('thief', 16, 0.88, 0.86),
  ranged('bard', 'bolt', [7.5, -19.2], 0.88, 0.48),
  ranged('witch', 'bolt', [7.0, -20.8], 0.88, 0.48),
  close('skeleton', 15, 1.06, 0.98, 0.22),
  close('slimelet', 14, 0.98, 0.92),
  close('phantom', 18, 0.96, 0.92),

  // 奇想时代 2B（9 个单位）
  close('wolf-rider', 20, 1.04, 0.98, 0.28),
  close('spider-rider', 20, 1.06, 1.0, 0.26),
  ranged('centaur', 'arrow', [14.6, -17.8], 1.04, 0.56),
  close('slime', 16, 1.24, 1.1, 0.25),
  close('goblin-trapper', 14, 1.08, 1.0, 0.2),
  ranged('goblin-kayak', 'javelin', [15.8, -13.7], 0.96, 0.5),
  close('dwarf-siegecart', 22, 1.44, 1.2, 0.34),
  close('orc-grunt', 16, 1.2, 1.08, 0.28),
  close('orc-chieftain', 19, 1.28, 1.14, 0.32),

  // 奇想时代 3A（14 个单位）
  close('royal-cavalry', 23, 1.14, 1.06, 0.3),
  close('cataphract', 23, 1.24, 1.12, 0.32),
  ranged('mage', 'bolt', [6.4, -22.2], 0.92, 0.48),
  close('assassin', 17, 0.82, 0.82, 0.24),
  close('berserker', 17, 0.98, 0.94, 0.28),
  close('paladin', 18, 1.22, 1.1, 0.28),
  close('rune-guardian', 18, 1.32, 1.16, 0.3),
  close('griffin-rider', 23, 1.08, 1.02, 0.3),
  close('treant', 19, 1.44, 1.22, 0.32),
  close('ogre', 20, 1.38, 1.18, 0.32),
  close('minotaur', 20, 1.28, 1.14, 0.32),
  close('troll', 20, 1.36, 1.18, 0.32),
  close('gargoyle', 19, 1.08, 1.02, 0.28),
  ranged('harpy', 'bolt', [10.6, -14.2], 0.88, 0.46),

  // 奇想时代 3B（18 个单位）
  ranged('druid', 'bolt', [7.2, -23.0], 0.92, 0.48),
  ranged('necromancer', 'bolt', [6.8, -22.8], 0.94, 0.5),
  ranged('witch-doctor', 'bolt', [7.0, -23.0], 0.92, 0.48),
  close('cursed-knight', 23, 1.18, 1.08, 0.32),
  ranged('curser', 'bolt', [6.4, -21.2], 0.9, 0.48),
  ranged('illusionist', 'bolt', [6.8, -21.8], 0.88, 0.46),
  close('ghost', 18, 0.96, 0.92),
  close('hellhound', 21, 0.94, 0.92, 0.28),
  ranged('elf-archer', 'arrow', [10.4, -14.6], 1.04, 0.56),
  ranged('imp', 'bolt', [8.2, -13.6], 0.84, 0.44),
  ranged('fire-elemental', 'flame', [8.0, -16.8], 0.94, 0.5),
  ranged('water-elemental', 'bolt', [8.2, -16.2], 0.94, 0.5),
  close('earth-elemental', 20, 1.42, 1.22, 0.34),
  ranged('air-elemental', 'bolt', [8.4, -16.4], 0.86, 0.46),
  close('dwarf-king', 19, 1.28, 1.14, 0.32),
  ranged('dwarf-king-throw', 'axe', [8.0, -21.0], 0.88, 0.56),
  close('slime-giant', 18, 1.32, 1.14, 0.28),
  close('slime-boss', 21, 1.42, 1.2, 0.34),
  ranged('night-necromancer', 'bolt', [11.6, -21.0], 0.96, 0.52),

  // 奇想时代 4（13 个单位 + 龙骑士）
  close('royal-king', 19, 1.16, 1.06, 0.3),
  close('royal-guard', 19, 1.18, 1.08, 0.28),
  ranged('alchemist', 'grenade', [8.4, -15.6], 1.0, 0.54),
  close('werewolf', 20, 0.92, 0.9, 0.28),
  close('two-head-giant', 21, 1.42, 1.22, 0.34),
  ranged('siren', 'bolt', [8.6, -15.4], 0.92, 0.48),
  ranged('elementalist', 'bolt', [8.4, -21.6], 0.92, 0.48),
  close('vampire', 20, 0.94, 0.92, 0.28),
  close('clockwork-golem', 20, 1.44, 1.24, 0.34),
  close('hydra', 22, 1.34, 1.18, 0.34),
  close('phoenix', 23, 1.02, 0.98, 0.32),
  close('assassin-master', 19, 0.78, 0.8, 0.28),
  close('holy-knight-lord', 20, 1.26, 1.14, 0.32),
  close('dragoon-rider', 25, 1.16, 1.08, 0.34),

  // 奇想时代 5（7 个单位）
  close('unicorn-knight', 24, 1.12, 1.04, 0.32),
  close('stone-giant', 22, 1.52, 1.28, 0.36),
  close('bone-dragon', 24, 1.18, 1.1, 0.34),
  close('demon', 22, 1.12, 1.04, 0.32),
  ranged('elf-queen', 'arrow', [12.4, -15.4], 1.02, 0.56),
  ranged('archmage', 'bolt', [8.6, -24.4], 0.96, 0.52),
  close('angel', 23, 1.08, 1.02, 0.32),

  // 奇想时代 6（3 个战斗单位；dragon-egg 为孵化中的不动龙卵）
  close('sword-saint', 22, 1.06, 1.0, 0.34),
  ranged('evil-dragon-king', 'bolt', [14.8, -22.2], 1.12, 0.62),
  ranged('magic-dragon', 'bolt', [14.6, -19.6], 1.02, 0.54),
];

/** 魔法/草药/圣光/咒雾的呼吸微晕 */
export function magicGlow(
  c: CanvasRenderingContext2D,
  o: AngledUnitPaintOpts,
  x: number,
  y: number,
  r: number,
  color: string,
  phaseOffset = 0,
): void {
  if (!o.idle && !o.march && !o.combat) return;
  const wave = o.idle
    ? Math.sin(o.idle.wheel * 2.4 + phaseOffset)
    : o.combat
      ? Math.sin(o.combat.elapsed * 0.018 + phaseOffset)
      : Math.sin((o.march?.travel ?? 0) * 0.35 + phaseOffset);
  const boost = o.combat ? 1.28 : 1;
  c.save();
  c.globalAlpha *= (0.34 + 0.34 * (0.5 + 0.5 * wave)) * boost;
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r * (0.92 + 0.22 * (0.5 + 0.5 * wave)) * boost, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/** 飞行翼拍打或幽灵漂浮的连续相位（优先响应战斗与行军，行军按体型速度比例慢拍蓄力） */
export function flapPhase(o: AngledUnitPaintOpts, speed = 4.2, offset = 0): number {
  if (o.combat) {
    const t = o.combat.elapsed / Math.max(1, o.combat.motion.msPerSecond);
    return t * speed * 1.35 + offset;
  }
  if (o.march) return o.march.travel * 0.022 * speed + offset;
  if (o.idle) return o.idle.wheel * speed + offset;
  return offset;
}

/** 三段关节振翅运动学快照（肩→肘腕→翼尖相位递延 + 上收下展 + 下拍气浪） */
export interface WingKinematics {
  animated: boolean;
  ph: number;
  /** 兼容主挥拍值 ∈ [-1.3, 1.3]（正值 = 强力下拍底点，负值 = 高抬蓄力顶点） */
  stroke: number;
  /** 肩关节主驱动 ∈ [-1.3, 1.3]（负值高举蓄力，正值深压下拍） */
  shoulder: number;
  /** 肘/腕关节滞后波 ∈ [-1.3, 1.3]（延迟 ~39°） */
  wristLag: number;
  /** 翼尖/飞羽梢滞后鞭甩 ∈ [-1.3, 1.3]（延迟 ~76°） */
  tipLag: number;
  /** 展翼/收折系数 ∈ [-1, 1.2]（正值下拍满展迎风，负值上抬内收减阻） */
  spread: number;
  /** 下拍爆发气浪强度 ∈ [0, 1]（在强力下拍或攻击轰击瞬间触发） */
  gust: number;
  /** 滞后于下拍的机身升力起伏（像素，负值向上托起） */
  lift: number;
  /** 随下拍推力或攻击俯冲产生的胸脯仰俯角（弧度） */
  pitch: number;
  /** 地面投影随飞行高度微调的缩放系数 */
  shadowScale: number;
}

const STATIC_WING: WingKinematics = {
  animated: false,
  ph: 0,
  stroke: 0,
  shoulder: 0,
  wristLag: 0,
  tipLag: 0,
  spread: 0,
  gust: 0,
  lift: 0,
  pitch: 0,
  shadowScale: 1,
};

/**
 * 写实三段关节非对称振翅运动学（待机 / 重翼行军 / 战斗三段蓄力扑击全覆盖）：
 * - 待机：C∞ 周期相位扭曲实现「快而爆发的下拍（35%）+ 慢而内收的回抬（65%）」
 * - 行军：按体型速度慢拍推进，自动增强扫掠幅度、下拍气浪与前倾俯角，呈现巨翼破风力量感
 * - 攻击：联动 pose.joints.front（蓄力 load → 巨翼高举怒张；出击 strike/release → 猛烈下拍鞭甩 + 冲击气浪）
 */
export function wingStroke(
  o: AngledUnitPaintOpts,
  speed = 3.0,
  offset = 0,
  bobAmp = 1.05,
): WingKinematics {
  if (!o.idle && !o.march && !o.combat) return { ...STATIC_WING, ph: offset };
  const ph = flapPhase(o, speed, offset);
  // 大翅膀行军时相位扭曲更深：下拍更有爆发力、回抬更从容厚重
  const marchW = o.march ? Math.min(1, o.march.front.weight) : 0;
  const skew1 = 0.42 + marchW * 0.12;
  const p = ph + skew1 * Math.sin(ph) + 0.12 * Math.sin(2 * ph);
  const dp = 1 + skew1 * Math.cos(ph) + 0.24 * Math.cos(2 * ph);
  const powerMul = 1 + marchW * 0.28;

  let shoulder = Math.sin(p) * powerMul;
  let wristLag = Math.sin(p - 0.68) * powerMul;
  let tipLag = Math.sin(p - 1.32) * (1 + marchW * 0.34);
  const vel = Math.cos(p) * dp;
  let spread = Math.max(-1, Math.min(1.18, vel * (0.68 + marchW * 0.18)));
  let gust = Math.min(
    1,
    (Math.max(0, Math.sin(p - 0.22) * Math.max(0, Math.cos(p))) / 0.35) * (1 + marchW * 0.45),
  );
  let lift = -Math.sin(p - 0.95) * bobAmp * (1 + marchW * 0.35);
  let pitch = Math.cos(p - 0.6) * (0.042 + marchW * 0.024) + marchW * 0.085;

  // 战斗攻击姿态三段关节联动：蓄力高举怒张 -> 扑击/吐息猛力下拍鞭甩 -> 余波回稳
  const f = o.combat ? o.pose?.joints?.front : undefined;
  if (f) {
    const load = Math.max(0, Math.min(1, f.load));
    const hit = Math.max(0, Math.min(1, Math.max(f.strike, f.release)));
    const follow = Math.max(0, Math.min(1, f.follow));
    const blend = Math.min(1, load * 1.15 + hit * 1.35 + follow * 0.45);
    if (blend > 0.001) {
      const atkShoulder = -1.22 * load + 1.32 * hit + 0.15 * follow;
      const atkWrist = -0.88 * load + 1.08 * hit + 0.32 * follow;
      const atkTip = -0.36 * load + 0.78 * hit + 0.52 * follow;
      const atkSpread = Math.max(-0.5, Math.min(1.2, 0.75 * load + 1.18 * hit - 0.25 * follow));
      const atkGust = Math.min(1, hit * 1.42 + follow * 0.25);
      const atkLift = -1.85 * load + 1.15 * hit;
      const atkPitch = -0.12 * load + 0.16 * hit;

      shoulder = shoulder * (1 - blend) + atkShoulder * blend;
      wristLag = wristLag * (1 - blend) + atkWrist * blend;
      tipLag = tipLag * (1 - blend) + atkTip * blend;
      spread = spread * (1 - blend) + atkSpread * blend;
      gust = Math.max(gust, atkGust);
      lift = lift * (1 - blend * 0.78) + atkLift * (blend * 0.78);
      pitch = pitch * (1 - blend * 0.85) + atkPitch * (blend * 0.85);
    }
  }

  const shadowScale = 1 + (lift / Math.max(0.5, bobAmp)) * 0.085;
  return {
    animated: true,
    ph,
    stroke: Math.max(-1.3, Math.min(1.3, shoulder)),
    shoulder,
    wristLag,
    tipLag,
    spread,
    gust,
    lift,
    pitch,
    shadowScale,
  };
}

/**
 * 侧面 3/4 视角三段关节变形：将任意翼骨/翼膜/飞羽顶点按离肩距离施加真实扫掠弧线、
 * 肘腕滞后折曲、翼尖鞭甩与下拍迎风鼓张。静态图鉴态原样返回，零回归。
 */
export function sideWingPt(
  ox: number,
  oy: number,
  x: number,
  y: number,
  w: WingKinematics,
  span: number,
  amp = 1.0,
): [number, number] {
  if (!w.animated) return [x, y];
  const dx = x - ox;
  const dy = y - oy;
  const dist = Math.hypot(dx, dy);
  const r = Math.min(1.2, dist / Math.max(4, span));
  const wWrist = Math.max(0, Math.min(1, (r - 0.16) / 0.50));
  const wTip = Math.max(0, Math.min(1, (r - 0.46) / 0.52));
  // 主扫掠角：上抬（shoulder=-1）高举收紧，下拍（shoulder=+1）大力横扫至腹侧下方！
  const aShoulder = -(w.shoulder * 0.58 + 0.18) * amp;
  const aWrist = -(w.wristLag - w.shoulder) * 0.46 * amp;
  const aTip = -(w.tipLag - w.wristLag) * 0.64 * amp;
  const theta = aShoulder + wWrist * aWrist + wTip * aTip;

  // 上抬内收减风阻，下拍满展迎风鼓张
  const spanScale = 1 + (w.spread >= 0 ? w.spread * 0.12 : w.spread * 0.18) * Math.min(1, r * 1.15);
  const sdx = dx * spanScale;
  const sdy = dy * (1 + (w.spread >= 0 ? w.spread * 0.08 : w.spread * 0.10) * wWrist);
  const cs = Math.cos(theta);
  const sn = Math.sin(theta);
  // 下拍空气阻力造成的后缘轻微向上鼓弧（质感张力）
  const billow = -w.gust * 1.65 * wWrist * (1 - wTip * 0.35) * amp;
  return [ox + sdx * cs - sdy * sn, oy + sdx * sn + sdy * cs + billow];
}

/**
 * 正面左右对称视角三段关节变形：上抬时肘部内收、翼尖柔顺下垂，
 * 下拍时双翼轰然展宽、肘腕与翼尖逐级鞭甩下压至肩线以下。
 */
export function frontWingPt(
  ox: number,
  oy: number,
  x: number,
  y: number,
  side: -1 | 1,
  w: WingKinematics,
  span: number,
  amp = 1.0,
): [number, number] {
  if (!w.animated) return [x, y];
  const dx = x - ox;
  const dy = y - oy;
  const dist = Math.hypot(dx, dy);
  const r = Math.min(1.2, dist / Math.max(4, span));
  const wWrist = Math.max(0, Math.min(1, (r - 0.16) / 0.50));
  const wTip = Math.max(0, Math.min(1, (r - 0.46) / 0.52));

  const aShoulder = (w.shoulder * 0.54 + 0.14) * amp;
  const aWrist = (w.wristLag - w.shoulder) * 0.45 * amp;
  const aTip = (w.tipLag - w.wristLag) * 0.62 * amp;
  const theta = side * (aShoulder + wWrist * aWrist + wTip * aTip);

  // 上抬明显内收（透视收折），下拍全力外展
  const foldX = 1 + (w.spread >= 0 ? w.spread * 0.14 : w.spread * 0.24) * Math.min(1, r * 1.15);
  const stretchY = 1 + (w.spread >= 0 ? w.spread * 0.06 : -w.spread * 0.09) * wWrist;
  const sdx = dx * foldX;
  const sdy = dy * stretchY;
  const cs = Math.cos(theta);
  const sn = Math.sin(theta);
  const billow = -w.gust * 1.45 * wWrist * (1 - wTip * 0.3) * amp;
  return [ox + sdx * cs - sdy * sn, oy + sdx * sn + sdy * cs + billow];
}

/**
 * 强力下拍瞬间的空气下洗气浪（轻盈克制的弧形风压线，赋予巨翼破风的打击感）。
 */
export function drawWingGust(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  gust: number,
  color: string,
  tilt = 0,
): void {
  if (gust < 0.08) return;
  const g = Math.min(1, gust);
  const drop = (1 - g) * 3.6;
  c.save();
  c.translate(x, y + drop);
  c.rotate(tilt);
  c.strokeStyle = color;
  c.lineCap = 'round';
  c.globalAlpha *= g * 0.54;
  c.lineWidth = 1.15 + g * 0.35;
  c.beginPath();
  c.ellipse(0, 0, rx * (0.86 + g * 0.26), ry * (0.82 + g * 0.24), 0, 0.16 * Math.PI, 0.84 * Math.PI);
  c.stroke();
  c.globalAlpha *= 0.65;
  c.lineWidth = 0.78;
  c.beginPath();
  c.ellipse(0, 2.3, rx * (0.64 + g * 0.22), ry * 0.68, 0, 0.2 * Math.PI, 0.8 * Math.PI);
  c.stroke();
  if (g > 0.58) {
    c.globalAlpha *= (g - 0.58) * 1.4;
    c.lineWidth = 0.65;
    c.beginPath();
    c.ellipse(0, 4.4, rx * (1.02 + g * 0.18), ry * 0.72, 0, 0.22 * Math.PI, 0.78 * Math.PI);
    c.stroke();
  }
  c.restore();
}

/**
 * 对单侧翅膀施加带 3D 透视透缩与羽翼/翼膜柔韧弯曲的振翅变换（备用兼容接口）。
 */
export function applyWingFlap(
  c: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  stroke: number,
  side: -1 | 1,
  amp = 0.24,
): void {
  const down = Math.max(0, stroke);
  const up = Math.max(0, -stroke);
  const angle = side * stroke * amp;
  const sx = 1 + down * 0.055 - up * 0.13 - stroke * stroke * 0.04;
  const sy = 1 + down * 0.06 - up * 0.09;
  const skewY = side * stroke * 0.09;
  c.translate(ox, oy);
  c.rotate(angle);
  c.transform(sx, skewY, 0, sy, 0, 0);
  c.translate(-ox, -oy);
}

/** 史莱姆软体果冻弹性挤压拉伸（保留底部接地） */
export function slimeSquash(c: CanvasRenderingContext2D, o: AngledUnitPaintOpts, offset = 0): void {
  let sq = 0;
  if (o.idle) sq = Math.sin(o.idle.wheel * 2.8 + offset) * 0.075;
  else if (o.march) sq = Math.sin(o.march.front.phase + offset) * 0.14 * o.march.front.weight;
  const strike = o.pose?.joints?.front.strike ?? 0;
  const load = o.pose?.joints?.front.load ?? 0;
  sq += load * 0.16 - strike * 0.18;
  if (sq) c.scale(1 + sq, 1 - sq * 0.88);
}
