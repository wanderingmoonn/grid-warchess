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

/** 飞行翼拍打或幽灵漂浮的连续相位 */
export function flapPhase(o: AngledUnitPaintOpts, speed = 4.2, offset = 0): number {
  if (o.idle) return o.idle.wheel * speed + offset;
  if (o.march) return o.march.travel * 0.24 + offset;
  if (o.combat) return o.combat.elapsed * 0.011 * speed + offset;
  return offset;
}

/**
 * 写实非对称振翅曲线：
 * - stroke ∈ [-1, 1]：正值 = 有力下拍（快速展翼压风），负值 = 柔和回抬（微收折翼减小风阻）
 * - lift：滞后下拍半拍的机体起伏（下拍压风后托起躯干，告别轻飘飘）
 */
export function wingStroke(o: AngledUnitPaintOpts, speed = 3.2, offset = 0, bobAmp = 1.05) {
  if (!o.idle && !o.march && !o.combat) return { ph: offset, stroke: 0, lift: 0, pitch: 0 };
  const ph = flapPhase(o, speed, offset);
  const raw = Math.sin(ph) + 0.28 * Math.sin(2 * ph - 0.65);
  const stroke = Math.max(-1, Math.min(1, raw * 0.84));
  const lift = -Math.sin(ph - 0.85) * bobAmp;
  const pitch = Math.cos(ph - 0.5) * 0.028;
  return { ph, stroke, lift, pitch };
}

/**
 * 对单侧翅膀施加带 3D 透视透缩与羽翼/翼膜柔韧弯曲的振翅变换（告别僵硬铁板摆动）。
 * @param side -1 表示向左侧（-X）伸展的翼（含所有侧面双翼及正面左翼）；+1 表示向右侧（+X）伸展的正面右翼。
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
  // 下拍充分展翼，上抬顺气流微收折翼；极值处带自然透视缩短
  const sx = 1 + down * 0.055 - up * 0.13 - stroke * stroke * 0.04;
  const sy = 1 + down * 0.06 - up * 0.09;
  // 翼梢顺拍打方向微滞弯曲（柔和剪切感）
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
