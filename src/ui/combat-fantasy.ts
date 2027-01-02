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
 * 侧面 3/4 视角刚体双段关节 + 3D 透视振翅变换：
 * 去除原先连续正弦弯曲造成的“平面橡皮筋蠕动”，改以肩→肘刚体前掠与肘→翼尖折展模拟真实 3D 透缩。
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
  // 真实 3D 上抬内收（肘部折叠缩宽）与下拍强力外展（迎风展面）
  const down = Math.max(0, w.spread);
  const up = Math.max(0, -w.spread);
  const foldSpan = 1 + down * 0.14 - up * 0.32 * Math.min(1, r * 1.15);
  // 弦宽透视：上抬侧刃切风（翼面变窄），下拍宽面压风（翼面张开）
  const chordBank = 1 + down * 0.14 - up * 0.24;
  // 刚体分段铰链：内翼（r <= 0.48）保持硬骨直杆，仅在肘腕关节后叠加干净的折角与轻微气动翼尖滞后
  const elbowBend = Math.max(0, r - 0.45) / 0.55;
  const aShoulder = -(w.shoulder * 0.52 + 0.12) * amp;
  const aElbow = -(w.wristLag - w.shoulder) * 0.28 * amp;
  const aTip = -(w.tipLag - w.wristLag) * 0.22 * amp;
  const theta = aShoulder + elbowBend * aElbow + elbowBend * elbowBend * aTip;

  const sdx = dx * foldSpan;
  const sdy = dy * chordBank;
  const cs = Math.cos(theta);
  const sn = Math.sin(theta);
  // 3D 前掠/后仰深度投影：下拍时双翼向前下方扫掠，上抬时向后上方收起
  const sweepZ = (w.shoulder * 2.6 + down * 1.8) * r * amp;
  const billow = -w.gust * 1.15 * elbowBend * amp;
  return [ox + sdx * cs - sdy * sn + sweepZ * 0.24, oy + sdx * sn + sdy * cs + sweepZ * 0.52 + billow];
}

/**
 * 正面左右对称视角刚体双段关节 + 3D 透视折翼变换：
 * - 上抬回程：肘部清晰向内折叠（水平翼展剧烈透缩）、翼面侧转切风变窄、向后上方收回；
 * - 强力下拍：顶点处肘部轰然弹直满展、宽翼面向前下方猛烈扫掠过肩线，杜绝平面扭曲蠕动。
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
  const down = Math.max(0, w.spread);
  const up = Math.max(0, -w.spread);

  // 上抬时强 3D 折肘透缩（水平缩窄可达 36%），下拍顶点轰然展宽
  const foldX = 1 + down * 0.14 - up * 0.36 * Math.min(1, r * 1.1);
  // 弦向翻转透视：上抬侧刃切风（翼面压薄），下拍迎风全幅展开
  const chordBank = 1 + down * 0.15 - up * 0.28;
  // 刚体肩-肘分段角：内侧硬骨无弯曲，肘关节外侧呈利落折角，仅在翼尖末端保留极克制的气动弹性
  const elbowBend = Math.max(0, r - 0.44) / 0.56;
  const aShoulder = (w.shoulder * 0.48 + 0.1) * amp;
  const aElbow = (w.wristLag - w.shoulder) * 0.26 * amp;
  const aTip = (w.tipLag - w.wristLag) * 0.2 * amp;
  const theta = side * (aShoulder + elbowBend * aElbow + elbowBend * elbowBend * aTip);

  const sdx = dx * foldX;
  const sdy = dy * chordBank;
  const cs = Math.cos(theta);
  const sn = Math.sin(theta);
  // 真实 3D Z 轴前扫投影：下拍向前下方压入前景，上抬向后上方抽离
  const sweepZ = (w.shoulder * 3.1 + down * 2.1) * r * amp;
  const billow = -w.gust * 1.05 * elbowBend * amp;
  return [ox + sdx * cs - sdy * sn + side * sweepZ * 0.18, oy + sdx * sn + sdy * cs + sweepZ * 0.58 + billow];
}

/** 真实 3D 刚体三关节翼骨架快照（肩→肘→腕→多根独立主羽/翼指 + 3D 受光翻面系数） */
export interface Wing3DRig {
  shoulder: [number, number];
  elbow: [number, number];
  wrist: [number, number];
  /** 根部后缘接背点 */
  rootBack: [number, number];
  /** 肘部后缘点 */
  elbowBack: [number, number];
  /** 各根独立主飞羽/翼指的根部与尖端（从外侧第一主羽向内排列） */
  feathers: Array<{ root: [number, number]; tip: [number, number]; trailing: [number, number] }>;
  /** 3D 翼面受光翻面系数 ∈ [0.15, 1.0]：下拍背光面迎阳高亮，上抬侧刃/腹面压暗 */
  faceLit: number;
  /** 翼面弦向展开度 ∈ [0.42, 1.15] */
  chord: number;
  /** 3D 深度偏移（正值表示正在向前下方强力扫掠） */
  forwardZ: number;
}

export interface Wing3DConfig {
  /** 上臂骨长（肩→肘） */
  humerus: number;
  /** 前臂骨长（肘→腕） */
  forearm: number;
  /** 主飞羽/翼指数量（4~6） */
  count: number;
  /** 最外侧第一主羽/翼指长度 */
  primaryLen: number;
  /** 内翼弦宽 */
  innerChord: number;
  /** 翼展缩放 */
  scale?: number;
}

/**
 * 真实 3D 刚体关节翼求解器：
 * 在三维空间 (X外展, Y抬升, Z前掠) 中按刚体骨骼链求解 肩→肘→腕→扇形主羽/翼指，
 * 再经由斜俯视等轴相机投影到 2D 画布，彻底根除平面橡胶蠕动，呈现硬朗的折肘回抬与重磅前扫下拍！
 */
export function solveWing3D(
  ox: number,
  oy: number,
  side: -1 | 1,
  w: WingKinematics,
  cfg: Wing3DConfig,
): Wing3DRig {
  const sc = (cfg.scale ?? 1) * (side === -1 ? 1.0 : 0.94);
  const L1 = cfg.humerus * sc;
  const L2 = cfg.forearm * sc;
  const pLen = cfg.primaryLen * sc;
  const chord0 = cfg.innerChord * sc;

  // 斜俯视相机投影：(X向两侧, Y向上, Z朝向屏幕前方) -> 2D 屏幕点
  const proj = (x3: number, y3: number, z3: number): [number, number] => [
    ox + side * (x3 + z3 * 0.16),
    oy - y3 + z3 * 0.56,
  ];

  // 静态图鉴姿态：庄严舒展的微拱展翼
  if (!w.animated) {
    const e3: [number, number, number] = [L1 * 0.72, L1 * 0.68, -L1 * 0.18];
    const wr3: [number, number, number] = [e3[0] + L2 * 0.88, e3[1] + L2 * 0.44, e3[2] + L2 * 0.14];
    const feathers: Wing3DRig['feathers'] = [];
    for (let i = 0; i < cfg.count; i++) {
      const f = i / Math.max(1, cfg.count - 1);
      const root3: [number, number, number] = [
        wr3[0] * (1 - f * 0.52) + e3[0] * (f * 0.52),
        wr3[1] * (1 - f * 0.52) + e3[1] * (f * 0.52) - f * 1.4,
        wr3[2] * (1 - f * 0.52) + e3[2] * (f * 0.52),
      ];
      const len = pLen * (1 - f * 0.46);
      const ang = -0.14 - f * 1.12;
      const tip3: [number, number, number] = [
        root3[0] + Math.cos(ang) * len,
        root3[1] + Math.sin(ang) * len,
        root3[2] + (0.25 - f * 0.35) * len * 0.35,
      ];
      const trail3: [number, number, number] = [
        root3[0] + Math.cos(ang - 0.24) * len * 0.78,
        root3[1] + Math.sin(ang - 0.24) * len * 0.78,
        root3[2] - 0.6,
      ];
      feathers.push({ root: proj(...root3), tip: proj(...tip3), trailing: proj(...trail3) });
    }
    return {
      shoulder: proj(0, 0, 0),
      elbow: proj(...e3),
      wrist: proj(...wr3),
      rootBack: proj(1.0, -chord0 * 0.46, -1.2),
      elbowBack: proj(e3[0] * 0.85, e3[1] - chord0 * 0.82, e3[2] - 1.4),
      feathers,
      faceLit: 0.78,
      chord: 0.96,
      forwardZ: 0,
    };
  }

  // 动态 3D 刚体关节解算：
  // s ∈ [-1.3, 1.3]（负 = 高举蓄力，正 = 深压下拍）；down/up 区分爆发下拍与折肘回程
  const s = Math.max(-1.25, Math.min(1.25, w.shoulder));
  const down = Math.max(0, Math.min(1.15, w.spread));
  const up = Math.max(0, Math.min(1, -w.spread));

  // 1. 刚体上臂（肩→肘）：
  // 上抬时向后高举（elev高、yaw负），下拍时向前下方猛压（elev落、yaw显著为正！）
  const elev1 = 0.74 - s * 0.56;
  const yaw1 = 0.16 + s * 0.44 + down * 0.24 - up * 0.28;
  const e3: [number, number, number] = [
    L1 * Math.cos(elev1) * Math.cos(yaw1),
    L1 * Math.sin(elev1),
    L1 * Math.cos(elev1) * Math.sin(yaw1),
  ];

  // 2. 刚体前臂（肘→腕）：
  // 核心立体感来源：上抬回程时肘关节剧烈内折（tuck），到达顶点瞬间轰然弹直外展！
  const tuck = up * 0.62;
  const elev2 = elev1 - 0.28 - (w.wristLag - s) * 0.34 + tuck * 0.42;
  const yaw2 = yaw1 + 0.18 + down * 0.32 - tuck * 0.78;
  const ext2 = 1 - tuck * 0.34 + down * 0.08;
  const wr3: [number, number, number] = [
    e3[0] + L2 * ext2 * Math.cos(elev2) * Math.cos(yaw2),
    e3[1] + L2 * ext2 * Math.sin(elev2),
    e3[2] + L2 * ext2 * Math.cos(elev2) * Math.sin(yaw2),
  ];

  // 3. 翼面 3D 翻面角（弦宽与受光翻转）：
  // 下拍：宽翼面正对空气与镜头（chord高、faceLit亮）；上抬：侧刃切风（chord压薄、faceLit暗）
  const chord = Math.max(0.42, Math.min(1.16, 0.84 + down * 0.28 - up * 0.38));
  const faceLit = Math.max(0.16, Math.min(1.0, 0.58 + down * 0.42 - up * 0.40));
  const fanSpread = Math.max(0.54, Math.min(1.18, 0.92 + down * 0.24 - up * 0.34));
  // 气动尖端微弯（仅下拍迎风阻微翘，绝不蠕动）
  const aeroFlex = (w.tipLag - w.wristLag) * 0.18;

  const feathers: Wing3DRig['feathers'] = [];
  for (let i = 0; i < cfg.count; i++) {
    const f = i / Math.max(1, cfg.count - 1);
    // 羽根沿腕→肘刚体前缘均匀排布
    const root3: [number, number, number] = [
      wr3[0] * (1 - f * 0.58) + e3[0] * (f * 0.58),
      wr3[1] * (1 - f * 0.58) + e3[1] * (f * 0.58),
      wr3[2] * (1 - f * 0.58) + e3[2] * (f * 0.58),
    ];
    const len = pLen * (1 - f * 0.44) * (0.86 + 0.14 * fanSpread);
    // 每根硬羽沿 3D 扇面张开：下拍外扇广展，上抬顺着风流向后下收拢成利刃束
    const baseElev = elev2 - 0.34 - f * (0.88 * fanSpread) + aeroFlex * (1 - f * 0.5) - up * 0.36;
    const baseYaw = yaw2 + 0.12 - f * (0.48 * chord) - up * 0.45 + down * 0.26;
    const tip3: [number, number, number] = [
      root3[0] + len * Math.cos(baseElev) * Math.cos(baseYaw),
      root3[1] + len * Math.sin(baseElev),
      root3[2] + len * Math.cos(baseElev) * Math.sin(baseYaw),
    ];
    // 羽毛后缘（决定每根飞羽/膜瓣在当前 3D 翻角下的可见宽度）
    const trailAng = baseElev - 0.22 * chord;
    const trail3: [number, number, number] = [
      root3[0] + len * 0.76 * Math.cos(trailAng) * Math.cos(baseYaw - 0.18),
      root3[1] + len * 0.76 * Math.sin(trailAng),
      root3[2] + len * 0.76 * Math.cos(trailAng) * Math.sin(baseYaw - 0.18),
    ];
    feathers.push({ root: proj(...root3), tip: proj(...tip3), trailing: proj(...trail3) });
  }

  return {
    shoulder: proj(0, 0, 0),
    elbow: proj(...e3),
    wrist: proj(...wr3),
    rootBack: proj(1.0, -chord0 * 0.48 * chord, -1.2 - up * 1.4),
    elbowBack: proj(
      e3[0] * 0.86,
      e3[1] - chord0 * 0.86 * chord,
      e3[2] - 1.6 * chord,
    ),
    feathers,
    faceLit,
    chord,
    forwardZ: wr3[2],
  };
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
  if (o.march) sq = Math.sin(o.march.front.phase + offset) * 0.16 * o.march.front.weight;
  else if (o.idle) sq = Math.sin(o.idle.wheel * 2.8 + offset) * 0.075;
  const strike = o.pose?.joints?.front.strike ?? 0;
  const load = o.pose?.joints?.front.load ?? 0;
  sq += load * 0.16 - strike * 0.18;
  if (sq) c.scale(1 + sq, 1 - sq * 0.88);
}

/* =========================================================================
 * 四足奔袭关节动力学（真四拍驰骋/狼扑步态：肩髋→反折膝/跗关节→蹄爪）
 * ========================================================================= */
export interface QuadrupedLeg {
  hipX: number;
  hipY: number;
  kneeX: number;
  kneeY: number;
  footX: number;
  footY: number;
  lift: number;
  front: boolean;
  near: boolean;
}

export interface QuadrupedGait {
  active: boolean;
  weight: number;
  /** 腾空起伏（负值向上腾跃） */
  bob: number;
  /** 躯干俯仰角（后蹬仰胸、前落压胸） */
  pitch: number;
  /** 爆发前窜速度冲量（像素） */
  surgeX: number;
  /** 颈部前伸冲刺角 */
  neckPitch: number;
  /** 骑手前倾迎风角与颠簸偏移 */
  riderLean: number;
  riderBob: number;
  /** 尾部随奔袭甩尾角 */
  tailSwing: number;
  /** 地面投影缩放（腾空略缩） */
  shadowScale: number;
  /** 四条关节腿：[0:远后, 1:近后, 2:远前, 3:近前] */
  legs: readonly [QuadrupedLeg, QuadrupedLeg, QuadrupedLeg, QuadrupedLeg];
}

export interface QuadrupedRig {
  style: 'horse' | 'heavy' | 'wolf';
  /** 四腿髋/肩基准 X：[远后, 近后, 远前, 近前] */
  hipX: readonly [number, number, number, number];
  /** 髋/肩基准 Y（负值） */
  hipY: number;
  /** 远/近侧落地基准 Y（一般远侧 -0.6，近侧 +0.8） */
  groundY?: readonly [number, number];
  /** 步幅缩放（默认 1） */
  reach?: number;
}

/**
 * 统一计算四足坐骑/野兽的真四拍奔袭姿态与双节关节腿：
 * - `'wolf'`（狼/地狱犬）：旋转跃扑步态（后双几乎同蹬、前双接力扑出），极强收腹蓄力与舒展腾跃感！
 * - `'horse'`（战马/独角兽/半人马）：标准四拍横向奔袭（远后→近后→远前→近前），修长前伸、力透蹄底！
 * - `'heavy'`（重装具装战马）：沉重顿挫四拍重踏，步伐稳厚有力！
 */
export function quadrupedGait(opts: AngledUnitPaintOpts, rig: QuadrupedRig): QuadrupedGait {
  const j = opts.pose?.joints;
  const f = j?.front;
  const weight = opts.march ? opts.march.front.weight : (j?.pulse ?? 0);
  const active = weight > 0.02;
  const phase = opts.march ? opts.march.front.phase : (j ? j.stride * Math.PI * 2 : 0);
  const attackDrive = f ? f.strike * 1.0 - f.load * 0.55 : 0;

  const isWolf = rig.style === 'wolf';
  const isHeavy = rig.style === 'heavy';
  const reach = rig.reach ?? 1;

  // 四拍相位偏移：[远后, 近后, 远前, 近前]
  // 狼扑（旋转奔袭）：后双紧邻齐蹬 → 空中舒展 → 前双紧邻落地
  // 战马（横向奔袭）：四拍错峰推进，后蹬力与前伸弧线浑然一体
  const offsets: readonly [number, number, number, number] = isWolf
    ? [0.0, 0.36, 2.72, 3.12]
    : isHeavy
      ? [0.0, 0.68, 2.96, 3.64]
      : [0.0, 0.56, 2.84, 3.42];

  // 腾空起伏：后双蹬离到前双落地之间腾空最高（phase ≈ 1.4~2.3），落地压缩扎实
  const susp = Math.sin(phase - 0.55);
  const bob = active
    ? -(isWolf ? 2.55 : isHeavy ? 1.35 : 2.05) * weight * Math.max(-0.22, susp * 0.65 + 0.35)
    : 0;
  // 脊柱/躯干俯仰：后腿发力推离时抬头仰胸，前腿落地时压低前胸蓄势
  const pitch = active
    ? (isWolf ? 0.135 : isHeavy ? 0.068 : 0.095) * Math.sin(phase - 1.35) * weight + (isWolf ? 0.04 : 0.025) * weight + attackDrive * 0.06
    : attackDrive * 0.06;
  // 爆发前窜速度冲量：蹬地瞬间前冲、收腹瞬间蓄力
  const surgeX = active
    ? (isWolf ? 2.3 : isHeavy ? 1.15 : 1.75) * Math.cos(phase - 0.65) * weight
    : 0;
  const neckPitch = active
    ? (isWolf ? 0.14 : 0.095) * weight + 0.08 * Math.sin(phase - 0.9) * weight
    : 0;
  const riderLean = active
    ? (isHeavy ? 0.09 : 0.14) * weight + 0.045 * Math.sin(phase - 1.9) * weight + attackDrive * 0.1
    : attackDrive * 0.1;
  const riderBob = active ? Math.sin(phase - 1.15) * 0.55 * weight : 0;
  const tailSwing = active ? (isWolf ? 0.32 : 0.24) * weight + 0.16 * Math.sin(phase - 1.6) * weight : 0;
  const shadowScale = active ? 1 - Math.max(0, -bob) * 0.045 : 1;

  const [farG, nearG] = rig.groundY ?? [-0.55, 0.85];
  const strideFront = (isWolf ? 6.6 : isHeavy ? 4.8 : 6.1) * reach;
  const strideHind = (isWolf ? 6.4 : isHeavy ? 4.5 : 5.6) * reach;
  const liftFront = (isWolf ? 4.3 : isHeavy ? 2.9 : 3.9) * reach;
  const liftHind = (isWolf ? 4.1 : isHeavy ? 2.6 : 3.4) * reach;

  const mkLeg = (idx: 0 | 1 | 2 | 3): QuadrupedLeg => {
    const front = idx >= 2;
    const near = idx === 1 || idx === 3;
    const baseHipX = rig.hipX[idx];
    const hipX = baseHipX + surgeX;
    const hipY = rig.hipY + bob + baseHipX * pitch;
    const a = phase + offsets[idx];
    const swing = -Math.cos(a); // +1 向前伸展，-1 向后强力蹬踢
    const rawLift = Math.sin(a);
    // 落地支撑段保持踏实平踩（lift = 0），腾空回收段果断高抬屈膝！
    const lift = Math.max(0, rawLift) ** 0.82 * weight;
    const reachX = (front ? strideFront : strideHind) * swing * weight;
    // 前腿前伸略超肩位，后腿后蹬更深体现推进力
    const biasX = (front ? 1.1 : -1.0) * weight * reach;
    const footX = baseHipX + surgeX * 0.35 + reachX + biasX;
    const groundY = near ? nearG : farG;
    const footY = groundY - lift * (front ? liftFront : liftHind);
    // 解剖级反折关节：前肢腕膝向前微屈、收腿时明显前拱；后肢跗关节向后顶折蓄力！
    const bend = (front ? 1 : -1) * (0.95 + lift * (isWolf ? 2.5 : 2.15) + Math.max(0, front ? swing : -swing) * 0.75);
    const kneeX = (hipX + footX) * 0.5 + bend;
    const kneeY = (hipY + footY) * 0.5 - lift * 0.45;
    return { hipX, hipY, kneeX, kneeY, footX, footY, lift, front, near };
  };

  return {
    active,
    weight,
    bob,
    pitch,
    surgeX,
    neckPitch,
    riderLean,
    riderBob,
    tailSwing,
    shadowScale,
    legs: [mkLeg(0), mkLeg(1), mkLeg(2), mkLeg(3)],
  };
}

/**
 * 绘制单条双节奔袭四足腿（上段粗壮肌腱 + 下段修长管骨 + 蹄/爪），带描边清晰可读。
 */
export function drawQuadrupedLeg(
  ctx: CanvasRenderingContext2D,
  leg: QuadrupedLeg,
  edge: string,
  fill: string,
  hoof: string,
  upperW = 2.25,
  lowerW = 1.48,
): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const outline of [true, false]) {
    ctx.strokeStyle = outline ? edge : fill;
    ctx.lineWidth = upperW + (outline ? 0.95 : 0);
    ctx.beginPath();
    ctx.moveTo(leg.hipX, leg.hipY);
    ctx.lineTo(leg.kneeX, leg.kneeY);
    ctx.stroke();

    ctx.lineWidth = lowerW + (outline ? 0.85 : 0);
    ctx.beginPath();
    ctx.moveTo(leg.kneeX, leg.kneeY);
    ctx.lineTo(leg.footX, leg.footY);
    ctx.stroke();
  }
  // 蹄 / 狼爪着地段（随抬蹄角度自然收折）
  ctx.strokeStyle = hoof;
  ctx.lineWidth = lowerW + 0.25;
  ctx.beginPath();
  ctx.moveTo(leg.footX - 0.5, leg.footY);
  ctx.lineTo(leg.footX + 1.05, leg.footY + 0.25 + leg.lift * 0.3);
  ctx.stroke();
  ctx.restore();
}
