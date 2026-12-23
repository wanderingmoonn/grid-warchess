import { boardIdOf, boardOf } from '../core/board.ts';
import type { PlayerView } from '../core/fog.ts';
import { baseUnitType } from '../core/unit-variant.ts';
import type { CombatPose } from './combat-art.ts';
import type { LimbPose } from './combat-joints.ts';

type Cell = { x: number; y: number };
export type Travel = 'foot' | 'ride' | 'cart' | 'ship' | 'elephant';
// 仅为有原画动作的兵种播放。用兵种本体判定，借用棋子外观的雕像不继承步态。
const groups: Record<Travel, string[]> = {
  foot: [
    'militia',
    'ge',
    'archer',
    'scout',
    'farmer',
    'herder',
    'laborer',
    'anc_slinger',
    'anc_javelineer',
    'anc_axeman',
    'anc_skirmisher',
    'anc_engineer',
    'anc_nubian',
    'anc_bronzesword',
    'spearman',
    'longbow',
    'crossbow',
    'lumberjack',
    'miller',
    'med_manatarms',
    'med_pikeman',
    'med_doppelsoldner',
    'med_sapper',
    'anc_hoplite',
    'anc_legionary',
    'halberdier',
    'musketeer',
    'planter',
    'gp_lineinfantry',
    'gp_grenadier',
    'gp_sharpshooter',
    'gp_sapper',
    'combat-engineer',
    'rifleman',
    'foreman',
    'ind_trenchraider',
    'ind_flamethrower',
    'ind_gas',
    'mine-sweeper',
    'ind_sapper',
    'commando',
    'mod_paratrooper',
    'mod_pioneer',
    'hmg',
    'cnt_specops',
    'cnt_atgm',
    'goblin-grunt',
    'goblin-spearthrower',
    'zombie',
    'serpent-man',
    'orc-shaman',
    'swordsman',
    'ranger',
    'priest',
    'thief',
    'bard',
    'witch',
    'skeleton',
    'slimelet',
    'phantom',
    'slime',
    'goblin-trapper',
    'orc-grunt',
    'orc-chieftain',
    'mage',
    'assassin',
    'berserker',
    'paladin',
    'rune-guardian',
    'treant',
    'ogre',
    'minotaur',
    'troll',
    'druid',
    'necromancer',
    'witch-doctor',
    'curser',
    'illusionist',
    'ghost',
    'elf-archer',
    'fire-elemental',
    'water-elemental',
    'earth-elemental',
    'dwarf-king',
    'slime-giant',
    'slime-boss',
    'night-necromancer',
    'royal-king',
    'royal-guard',
    'alchemist',
    'werewolf',
    'two-head-giant',
    'elementalist',
    'clockwork-golem',
    'hydra',
    'assassin-master',
    'holy-knight-lord',
    'stone-giant',
    'elf-queen',
    'archmage',
    'sword-saint',
  ],
  ride: [
    'knight',
    'med_horsearcher',
    'hussar',
    'gp_cuirassier',
    'gp_dragoon',
    'elite-cavalry',
    'wolf-rider',
    'spider-rider',
    'centaur',
    'royal-cavalry',
    'cataphract',
    'cursed-knight',
    'hellhound',
    'unicorn-knight',
  ],
  elephant: ['anc_elephant'],
  cart: [
    'anc_chariot',
    'anc_standard',
    'anc_ram',
    'anc_ballista',
    'med_wagon',
    'med_trebuchet',
    'med_siegetower',
    'engineer',
    'mortar',
    'gp_siegecannon',
    'gp_culverin',
    'gp_rocket',
    'gp_quartermaster',
    'mg',
    'armoredcar',
    'agribusiness',
    'ind_landship',
    'ind_railwaygun',
    'ind_howitzer',
    'ind_trenchmortar',
    'tank',
    'artillery',
    'crew',
    'mod_heavytank',
    'mod_atgun',
    'mod_flak',
    'mod_spg',
    'mod_heavy_mortar',
    'minelayer-truck',
    'mod_supply',
    'ct_infantry',
    'ct_tank',
    'ct_howitzer',
    'ct_recon',
    'ct_logistics',
    'ct_sapper',
    'cnt_heli',
    'cnt_uav',
    'cnt_mbt',
    'cnt_sph',
    'cnt_mlrs',
    'cnt_sam',
    'cnt_mechinf',
    'cnt_engineer',
    'cnt_logistics',
    'poison-bat',
    'dwarf-siegecart',
    'griffin-rider',
    'gargoyle',
    'harpy',
    'imp',
    'air-elemental',
    'vampire',
    'phoenix',
    'dragoon-rider',
    'bone-dragon',
    'demon',
    'angel',
    'evil-dragon-king',
    'magic-dragon',
  ],
  ship: [
    'boat',
    'ferry',
    'anc_trireme',
    'tower_ship',
    'med_cog',
    'gunboat',
    'gp_shipofline',
    'ironclad',
    'mod_destroyer',
    'cnt_destroyer',
    'goblin-kayak',
    'siren',
  ],
};
const styles = new Map(
  (Object.keys(groups) as Travel[]).flatMap((kind) => groups[kind].map((id) => [id, kind] as const)),
);
export const travelKind = (type: string) => styles.get(type);
export interface March {
  id: string;
  type: string;
  kind: Travel;
  path: readonly Cell[];
  durationMs: number;
}
export interface Step {
  phase: number;
  weight: number;
  fold?: number;
}
export interface MarchFrame {
  from: Cell;
  to: Cell;
  fraction: number;
  kind: Travel;
  front: Step;
  back: Step;
  bob: number;
  tilt: number;
  travel: number;
  pose?: CombatPose;
  gliding?: boolean;
}

// 只消费规则返回的路径，不用终点反推路线。敌方刚出雾、掉入陷阱消失、跨图及跳跃都不补画。
export function planMarch(
  previous: PlayerView | undefined,
  view: PlayerView,
  paths: ReadonlyMap<string, Cell[]> | undefined,
  me?: string,
  budget?: number,
): March | undefined {
  if (!paths || paths.size !== 1 || !previous || previous.board !== view.board || budget === 0) return;
  const [id, path] = [...paths][0];
  const u = view.state.units.find((v) => v.id === id);
  const old = previous.state.units.find((v) => v.id === id);
  if (
    !u ||
    !old ||
    old.type !== u.type ||
    old.owner !== u.owner ||
    boardIdOf(u) !== view.board ||
    boardIdOf(old) !== view.board
  )
    return;
  const type = baseUnitType(u.type),
    kind = travelKind(type);
  const end = path.at(-1);
  if (!kind || path.length < 2 || old.x !== path[0].x || old.y !== path[0].y || end?.x !== u.x || end.y !== u.y) return;
  const { w, h } = boardOf(view.state, view.board);
  const fog = view.state.fog && u.owner !== me;
  const now = fog ? new Set(view.visibleByBoard[view.board]) : undefined;
  const then = fog ? new Set(previous.visibleByBoard[view.board]) : undefined;
  for (const [i, p] of path.entries()) {
    if (p.x < 0 || p.y < 0 || p.x >= w || p.y >= h) return;
    if (i && Math.max(Math.abs(path[i - 1].x - p.x), Math.abs(path[i - 1].y - p.y)) !== 1) return;
    if (now && then && (!now.has(p.y * w + p.x) || !then.has(p.y * w + p.x))) return;
  }
  const pace = kind === 'ride' ? 116 : kind === 'foot' ? 166 : kind === 'ship' ? 155 : 193;
  return { id, type, kind, path, durationMs: Math.min(budget ?? 820, 105 + pace * (path.length - 1)) };
}

const tau = 2 * Math.PI;
function smooth(v: number) {
  const t = Math.min(1, Math.max(0, v));
  return t * t * (3 - 2 * t);
}
// 姿态与走过的距离同步。只在起止缓动，中间转弯不逐格停顿。
export function marchFrame(m: March, elapsed: number): MarchFrame {
  const t = Math.min(1, Math.max(0, elapsed / m.durationMs));
  const span = m.path.length - 1;
  const distance = span * (0.56 * t + 0.44 * smooth(t));
  const index = Math.min(span - 1, Math.floor(distance));
  const weight = smooth(t * 7) * smooth((1 - t) * 7);
  const stride =
    distance *
    (m.kind === 'ride' || m.type === 'anc_chariot' || m.type === 'anc_standard'
      ? 0.82
      : m.kind === 'ship'
        ? 0.68
        : 1.18);
  const phase = tau * stride;
  const swing = Math.sin(phase) * weight;
  const travel = distance * 26;
  const foot = m.kind === 'foot';
  const ship = m.kind === 'ship';
  const frame: MarchFrame = {
    kind: m.kind,
    from: m.path[index],
    to: m.path[index + 1],
    fraction: distance - index,
    front: { phase, weight },
    back: { phase: phase + 2.35, weight },
    bob: foot ? -0.86 * weight * Math.sin(phase) ** 2 : ship ? 0.59 * swing : -0.32 * weight * Math.sin(phase) ** 2,
    tilt: foot ? 0.062 * weight + 0.036 * swing : ship ? 0.034 * swing : 0.018 * swing,
    travel,
  };
  if (
    m.type === 'mod_paratrooper' ||
    m.type === 'cnt_heli' ||
    m.type === 'cnt_uav' ||
    m.type === 'poison-bat' ||
    m.type === 'phantom' ||
    m.type === 'griffin-rider' ||
    m.type === 'gargoyle' ||
    m.type === 'harpy' ||
    m.type === 'ghost' ||
    m.type === 'imp' ||
    m.type === 'air-elemental' ||
    m.type === 'night-necromancer' ||
    m.type === 'vampire' ||
    m.type === 'phoenix' ||
    m.type === 'dragoon-rider' ||
    m.type === 'bone-dragon' ||
    m.type === 'demon' ||
    m.type === 'archmage' ||
    m.type === 'angel' ||
    m.type === 'evil-dragon-king' ||
    m.type === 'magic-dragon'
  ) {
    frame.gliding = true;
    frame.bob = 0;
    frame.tilt = 0;
  }
  if (foot) return frame;
  // 复用原画的车轴、风帆、船桨和坐骑关节。射击和挥砍参数始终为零。
  const idle: LimbPose = {
    lean: 0,
    load: 0,
    strike: 0,
    aim: 0,
    release: 0,
    empty: false,
    spin: 0,
    pull: 0,
    kick: 0,
    slack: 0,
    follow: 0,
  };
  frame.pose = { joints: { front: idle, back: idle, stride, pulse: weight, swing, travel, wave: ship ? swing : 0 } };
  if (m.type === 'knight') {
    const feet = [-7.2, -5.6, 4.8, 6.4].map((hip, i) => {
      const a = phase + (i === 0 || i === 3 ? 0 : Math.PI) + (i >= 2 ? 0.23 : 0);
      const lift = Math.max(0, Math.sin(a)) * 3.1 * weight;
      return { x: hip - 4.8 * Math.cos(a) * weight, y: (i % 2 ? 0.65 : -0.3) - lift, lift };
    });
    frame.pose.horse = { feet, run: weight, bob: -0.9 * weight * Math.sin(phase) ** 2, pitch: 0.042 * swing };
  }
  return frame;
}

// 护胫和小腿共用同一组膝、踝坐标，避免迈步时护甲留在原地。
export function legPoints(step: Step, side: number, hip = 7.5) {
  const a = step.phase + (side > 0 ? Math.PI : 0);
  const lift = Math.max(0, Math.sin(a)) * step.weight;
  const hx = side * 1.2,
    hy = -hip;
  const x = side * (2.65 - 2.05 * step.weight) - 3.65 * Math.cos(a) * step.weight;
  const fold = step.fold ?? 0;
  const y = side * 0.32 - 0.35 - 2.4 * lift - 3.4 * fold;
  const kneeX = (hx + x) * 0.5 + 0.45 + 2.25 * lift + 2.1 * fold,
    kneeY = (hy + y) * 0.5;
  return { hx, hy, x, y, lift, kneeX, kneeY };
}

// 沿原有裤腿、绑腿及鞋子的色板绘制两段腿。支撑脚向后蹬，另一只脚屈膝向前迈。
export function walkingLegs(
  ctx: CanvasRenderingContext2D,
  step: Step,
  edge: string,
  front: string,
  back: string,
  boot: string,
  hip = 7.5,
) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const side of [-1, 1]) {
    const { hx, hy, x, y, lift, kneeX, kneeY } = legPoints(step, side, hip);
    for (const outline of [true, false]) {
      ctx.lineWidth = outline ? 2.52 : 1.64;
      ctx.strokeStyle = outline ? edge : side > 0 ? front : back;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(kneeX, kneeY);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    ctx.strokeStyle = boot;
    ctx.lineWidth = 1.32;
    ctx.beginPath();
    ctx.moveTo(x - 0.52, y);
    ctx.lineTo(x + 1.32, y + 0.23 * lift);
    ctx.stroke();
  }
  ctx.restore();
}

// 水痕和落脚尘留在行进方向后方；使用棋盘坐标，绝不进入点选轮廓。
export function paintTrail(ctx: CanvasRenderingContext2D, m: MarchFrame) {
  if (m.gliding) return;
  const { weight, phase } = m.front;
  if (m.kind === 'ship') {
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const x = -(7 + ((m.travel + 6 * i) % 24));
        ctx.globalAlpha = (0.7 * weight * (31 + x)) / 24;
        ctx.strokeStyle = '#e4ffff';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(x, side * (4 - x * 0.18));
        ctx.quadraticCurveTo(x - 3, side * (4 - x * 0.18), x - 5, side * (6 - x * 0.18));
        ctx.stroke();
      }
    }
  } else {
    const heavy = m.kind !== 'foot';
    ctx.fillStyle = '#d7b67d';
    for (let i = 0; i < (heavy ? 6 : 3); i++) {
      const age = (phase / Math.PI + i * 0.37) % 1;
      ctx.globalAlpha = weight * 0.42 * (1 - age);
      ctx.beginPath();
      ctx.arc(-(heavy ? 8 : 4) - age * 11, (i % 2 ? 1 : -1) * (2 + age * 3), 0.6 + age * (heavy ? 2.8 : 1.6), 0, tau);
      ctx.fill();
    }
  }
}
