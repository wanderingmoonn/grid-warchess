import { boardIdOf, boardOf } from '../core/board.ts';
import type { PlayerView } from '../core/fog.ts';
import type { Unit } from '../core/types.ts';
import { baseUnitType } from '../core/unit-variant.ts';
import type { CombatPose } from './combat-art.ts';
import type { LimbPose } from './combat-joints.ts';
import type { IdlePose } from './idle.ts';

type Cell = { x: number; y: number };
export type Travel = 'foot' | 'ride' | 'cart' | 'ship' | 'elephant' | 'stone';
// 仅为有原画动作的兵种播放。用兵种本体判定，借用棋子外观的雕像不继承步态。
const groups: Record<Travel, string[]> = {
  stone: ['statue'],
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
    // 太空时代（space-age）5 名单兵宇航服部队
    'astronaut',
    'space_engineer',
    'space_trooper',
    'orbital_trooper',
    'orbital_guard',
    // 修真扩展（cultivation）12 名修士、宗门工人、阵师与化身
    'qi-cultivator',
    'sword-cultivator',
    'body-cultivator',
    'blood-cultivator',
    'soul-cultivator',
    'cultivation-servant',
    'cultivation-deacon',
    'cultivation-steward',
    'cultivation-formation-master',
    'cultivation-formation-master-2',
    'cultivation-formation-master-3',
    'cultivation-clone',
    // 城郭与物料扩展（city-works）步兵勤务单位
    'tax_collector',
    'quarrier',
    'minecrew',
    // 时代 7 装甲时代步行机甲步态（隼装飞翼后在画笔层自动切换悬浮态）
    'armor_hawk',
    'armor_anvil',
    'armor_forge',
    // 收容扩展（containment）陆行单位（雕像保留不继承步态的既有规则）
    'wax-effigy',
    'horror-elder',
    'chicken-human',
    'slender-man',
    'gel-lump',
    // 黑暗动乱扩展（dark-turmoil）地面步态单位
    'shadow-beast',
    'blood-pool',
    'flesh',
    'blood-core',
    'bone-skeleton',
    'bone-corpse',
    'bone-unnamed',
    'bronze-guard',
    'horn-guard',
    'puppet-master',
    'blood-medic',
    'kindred',
    'descendant',
    // 诸神之门扩展（gate-of-the-gods）地面步行单位
    'gate-prayer',
    'gate-celestial',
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
    // 诸神之门：奇美拉四足奔袭
    'deity-forge',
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
    // 诸神之门（gate-of-the-gods）浮空/羽翼神明平滑滑翔
    'deity-agni',
    'deity-odin',
    'deity-medicine',
    'deity-eris',
    'deity-nephthys',
    'deity-houtu',
    'deity-anubis',
    'deity-mirror',
    'deity-proserpina',
    'deity-yomi',
    'deity-vishnu',
    'deity-nuada',
    // 空军扩展（air）全 18 个航空单位（E4–E6）
    'af_balloon',
    'af_scout',
    'af_biplane',
    'af_fighter',
    'af_dive_bomber',
    'af_sturmovik',
    'af_heavy_bomber',
    'af_transport',
    'af_naval_plane',
    'af_jet',
    'af_stealth',
    'af_attack_jet',
    'af_heli',
    'af_drone',
    'af_strategic',
    'af_awacs',
    'af_ew',
    'af_heavy_transport',
    // 太空时代（space-age）4 种机动导弹
    'missile-cluster',
    'missile-cruise',
    'missile-ballistic',
    'missile-intercept',
    // 修真扩展（cultivation）4 件浮空法器与灵体
    'cultivation-artifact-wood',
    'cultivation-artifact-stone',
    'cultivation-artifact-water',
    'cultivation-artifact-fire',
    'cultivator-spirit',
    // 城郭与物料（现代卡车）
    'materials',
    // 收容（四足/载具/弹跳/悬空飞行/暗影滑行单位）
    'immortal-lizard',
    'reality-anchor-cart',
    'bouncy-ball',
    'reaper',
    'black-figure',
    // 黑暗动乱（悬空/飞行/诡异/帝系单位）
    'corpse-emperor',
    'mortal-immortal',
    'shade',
    'shadow-lord',
    'black-locust',
    'unnamable',
    'shadow-guard',
    'soul-hooker',
    'offspring',
    // 时代 7/8 装甲与聚变时代（超重履带陆行战列舰/悬浮母机/高速截击机/无人机/重工车辆）
    'armor_minecrew',
    'armor_agri',
    'armor_engineer',
    'armor_drone',
    'armor_tower',
    'armor_swarm',
    'armor_hunter',
    'armor_forge8',
    'armor_food8',
    'armor_drone2',
  ],
  ship: [
    'giant-eel',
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
    // 海军扩展（naval）全 37 艘机动舰艇（E2–E6）
    'nv_dromon',
    'nv_galley',
    'nv_carrack',
    'nv_treasure_ship',
    'nv_fireship',
    'nv_galleon',
    'nv_turtle_ship',
    'nv_sailing_frigate',
    'nv_frigate',
    'nv_monitor',
    'nv_torpedo_boat',
    'nv_minelayer',
    'nv_minesweeper',
    'nv_submarine',
    'nv_transport',
    'nv_cruiser',
    'nv_heavy_cruiser',
    'nv_light_cruiser',
    'nv_fleet_sub',
    'nv_landing_ship',
    'nv_fleet_carrier',
    'nv_battlecruiser',
    'nv_battleship',
    'nv_light_carrier',
    'nv_aviation_battleship',
    'nv_sub_tender',
    'nv_repair_ship',
    'nv_carrier',
    'nv_large_cruiser',
    'nv_aegis',
    'nv_attack_sub',
    'nv_ssk',
    'nv_amphib',
    'nv_missile_boat',
    'nv_lcs',
    'nv_usv',
    'nv_oiler',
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
  /** 行军同步的上身起伏、摇摆、披风猎猎与颈部惯性，避免“只有腿在动、上半身僵直”。 */
  marchIdle?: IdlePose;
  gliding?: boolean;
  /** 空军与聚变悬浮飞行器专属高空气流/离子拉烟尾迹 */
  airTrail?: 'jet' | 'prop' | 'heli' | 'ion';
}

// 只消费规则返回的路径，不用终点反推路线。敌方刚出雾、掉入陷阱消失、跨图及跳跃都不补画。
export function planMarch(
  previous: PlayerView | undefined,
  view: PlayerView,
  paths: ReadonlyMap<string, Cell[]> | undefined,
  me?: string,
  budget?: number,
  /** 规则确认在落点阵亡时，仍可播放本次可见的行军。 */
  arrival?: Unit,
): March | undefined {
  if (!paths || paths.size !== 1 || !previous || previous.board !== view.board || budget === 0) return;
  const [id, path] = [...paths][0];
  const u = view.state.units.find((v) => v.id === id) ?? (arrival?.id === id ? arrival : undefined);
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
  const isAir = type.startsWith('af_') || type.startsWith('missile-');
  const pace = kind === 'stone' ? 39 : isAir
    ? type === 'af_balloon'
      ? 172
      : type.startsWith('missile-')
        ? 110
        : 122
    : kind === 'ride'
      ? 132
      : kind === 'foot'
        ? 190
        : kind === 'ship'
          ? 165
          : 202;
  const cap = budget ?? (isAir ? 820 : kind === 'ride' ? 860 : 880);
  return { id, type, kind, path, durationMs: Math.min(cap, 115 + pace * (path.length - 1)) };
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
  const progress = m.kind === 'stone' ? smooth(t) : 0.56 * t + 0.44 * smooth(t);
  const distance = span * progress;
  const index = Math.min(span - 1, Math.floor(distance));
  const weight = smooth(t * 7) * smooth((1 - t) * 7);
  // 限制真实每秒步频上限：无论走 1 格还是 6 格，都保持沉稳有力的步频，杜绝长距离行军“双腿狂甩成残影”！
  const sec = m.durationMs / 1000;
  const isRideLike = m.kind === 'ride' || m.type === 'anc_chariot' || m.type === 'anc_standard';
  const perTile = isRideLike ? 0.54 : m.kind === 'ship' ? 0.50 : m.kind === 'foot' ? 0.66 : 0.72;
  const maxHz = isRideLike ? 2.45 : m.kind === 'ship' ? 1.65 : m.kind === 'foot' ? 2.15 : 2.2;
  const totalCycles = Math.min(span * perTile, sec * maxHz);
  const stride = totalCycles * progress;
  const phase = tau * stride;
  const swing = Math.sin(phase) * weight;
  const travel = distance * 26;
  // 只有合法且全程可见的移动才走到这里。雕像保持借用外观的原姿势，无呼吸或步态。
  if (m.kind === 'stone') {
    return {
      kind: m.kind, from: m.path[index], to: m.path[index + 1], fraction: distance - index,
      front: { phase, weight }, back: { phase, weight }, bob: 0, tilt: 0, travel, gliding: true,
    };
  }
  const foot = m.kind === 'foot';
  const ride = m.kind === 'ride';
  const ship = m.kind === 'ship';
  const isMissile = m.type.startsWith('missile-');
  const isIonHover =
    m.type === 'armor_swarm' ||
    m.type === 'armor_hunter' ||
    m.type === 'armor_drone2';
  const isAir = m.type.startsWith('af_') || isMissile;
  const airTrail: MarchFrame['airTrail'] = isIonHover
    ? 'ion'
    : !isAir || m.type === 'af_balloon'
      ? undefined
      : isMissile
        ? 'jet'
        : m.type === 'af_heli'
          ? 'heli'
          : m.type === 'af_jet' ||
              m.type === 'af_stealth' ||
              m.type === 'af_attack_jet' ||
              m.type === 'af_strategic' ||
              m.type === 'af_awacs' ||
              m.type === 'af_ew' ||
              m.type === 'af_heavy_transport'
            ? 'jet'
            : 'prop';
  const gliding =
    isAir ||
    isIonHover ||
    m.type === 'armor_drone' ||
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
    m.type === 'magic-dragon' ||
    m.type === 'cultivation-artifact-wood' ||
    m.type === 'cultivation-artifact-stone' ||
    m.type === 'cultivation-artifact-water' ||
    m.type === 'cultivation-artifact-fire' ||
    m.type === 'cultivator-spirit' ||
    (m.type.startsWith('deity-') && m.type !== 'deity-forge');

  // 行军合成全身联动姿态：步兵/骑兵在迈步与驰骋时，上身起伏、左右重心转移、披风猎猎、颈部惯性同步驱动！
  const marchIdle: IdlePose | undefined = gliding
    ? undefined
    : foot
      ? {
          breath: Math.sin(phase * 2 - 0.4) * 1.95 * weight,
          back: Math.sin((phase + 2.35) * 2 - 0.4) * 1.95 * weight,
          sway: Math.sin(phase) * 2.25 * weight,
          nod: 0.36 * Math.sin(phase * 2 - 0.7) * weight,
          wind: (1.2 + 0.55 * Math.sin(phase * 2)) * weight,
          wheel: phase * 0.5,
          smoke: stride * 0.65,
          afloat: false,
          marchLean: 0.068 * weight,
        }
      : ride
        ? {
            breath: Math.sin(phase - 0.6) * 0.9 * weight,
            back: Math.sin(phase - 0.6) * 0.9 * weight,
            sway: Math.sin(phase - 0.9) * 0.7 * weight,
            nod: 0.45 * Math.sin(phase - 0.85) * weight,
            wind: (1.65 + 0.6 * Math.sin(phase * 2)) * weight,
            wheel: phase * 0.65,
            smoke: stride * 0.8,
            afloat: false,
            marchLean: 0,
          }
        : {
            breath: 0,
            back: 0,
            sway: 0,
            nod: 0,
            wind: (1.05 + 0.35 * Math.sin(phase)) * weight,
            wheel: phase * 0.5,
            smoke: stride * 0.75,
            afloat: ship,
            marchLean: 0,
          };

  const navalShip = ship && m.type.startsWith('nv_');
  const frame: MarchFrame = {
    kind: m.kind,
    from: m.path[index],
    to: m.path[index + 1],
    fraction: distance - index,
    front: { phase, weight },
    back: { phase: phase + 2.35, weight },
    // 步兵脚踏实地，躯干重心与前倾交给 breathe/marchIdle 绕腰部驱动；骑兵与海军扩展舰艇的起伏纵摇由内部引擎驱动以免底圈/蹄底离面
    bob: gliding || ride || navalShip ? 0 : foot ? -1.15 * weight * Math.abs(Math.sin(phase)) : ship ? 0.59 * swing : -0.28 * weight * Math.sin(phase) ** 2,
    tilt: gliding || ride || navalShip ? 0 : foot ? 0.036 * weight + 0.022 * swing : ship ? 0.034 * swing : 0.016 * swing,
    travel,
    marchIdle,
    ...(gliding ? { gliding: true } : {}),
    ...(airTrail ? { airTrail } : {}),
  };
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
    // 原版骑士同步升级为四拍横向奔袭（远后→近后→远前→近前），更有速度感与力量感！
    const gallopOffsets = [0.0, 0.56, 2.84, 3.42];
    const susp = Math.sin(phase - 0.55);
    const feet = [-7.2, -5.6, 4.8, 6.4].map((hip, i) => {
      const front = i >= 2;
      const a = phase + gallopOffsets[i]!;
      const lift = Math.max(0, Math.sin(a)) ** 0.85 * (front ? 3.8 : 3.3) * weight;
      const reach = front ? 6.0 : 5.4;
      return {
        x: hip - reach * Math.cos(a) * weight + (front ? 0.9 : -0.8) * weight,
        y: (i % 2 ? 0.75 : -0.45) - lift,
        lift,
      };
    });
    frame.pose.horse = {
      feet,
      run: weight,
      bob: -1.95 * weight * Math.max(-0.2, susp * 0.65 + 0.35),
      pitch: 0.09 * Math.sin(phase - 1.35) * weight + 0.025 * weight,
    };
  }
  return frame;
}

// 护胫和小腿共用同一组膝、踝坐标，避免迈步时护甲留在原地。
export function legPoints(step: Step, side: number, hip = 7.5) {
  const a = step.phase + (side > 0 ? Math.PI : 0);
  // 落地支撑段保持踏实平踩，迈步回收段屈膝高抬，更贴合真实行军重心转移
  const lift = Math.max(0, Math.sin(a)) ** 0.85 * step.weight;
  const hx = side * 1.2,
    hy = -hip;
  const x = side * (2.5 - 1.95 * step.weight) - 3.95 * Math.cos(a) * step.weight;
  const fold = step.fold ?? 0;
  const y = side * 0.32 - 0.35 - 2.65 * lift - 3.4 * fold;
  const kneeX = (hx + x) * 0.5 + 0.55 + 2.55 * lift + 2.1 * fold,
    kneeY = (hy + y) * 0.5 - 0.35 * lift;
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
  if (m.airTrail) {
    const { weight } = m.front;
    ctx.save();
    ctx.lineCap = 'round';
    if (m.airTrail === 'ion') {
      // 聚变悬浮母舰 / 猎手 / 重装无人机：青蓝反重力离子滑流 + 底部微脉冲光环
      for (const side of [-1, 1]) {
        const y0 = -12.5 + side * 4.8;
        const grad = ctx.createLinearGradient(-6, y0, -34, y0 + side * 1.2);
        grad.addColorStop(0, 'rgba(92, 244, 255, 0.78)');
        grad.addColorStop(0.55, 'rgba(59, 240, 255, 0.34)');
        grad.addColorStop(1, 'rgba(59, 240, 255, 0)');
        ctx.globalAlpha = weight * 0.85;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.65;
        ctx.beginPath();
        ctx.moveTo(-6, y0);
        ctx.lineTo(-34, y0 + side * 1.2);
        ctx.stroke();
      }
      for (let i = 0; i < 4; i++) {
        const age = (m.travel * 0.055 + i * 0.25) % 1;
        ctx.globalAlpha = 0.38 * weight * (1 - age);
        ctx.strokeStyle = i % 2 === 0 ? '#5cf4ff' : '#d8ffff';
        ctx.lineWidth = 1.2 - age * 0.6;
        ctx.beginPath();
        ctx.ellipse(-6 - age * 18, -1.5, 4.5 + age * 4.5, 1.5 + age * 1.5, 0, 0, tau);
        ctx.stroke();
      }
    } else if (m.airTrail === 'heli') {
      // 武装直升机低空悬掠旋翼下洗气流波纹
      for (let i = 0; i < 4; i++) {
        const age = (m.travel * 0.05 + i * 0.25) % 1;
        ctx.globalAlpha = 0.28 * weight * (1 - age);
        ctx.strokeStyle = '#dff5ff';
        ctx.lineWidth = 1.15 - age * 0.5;
        ctx.beginPath();
        ctx.ellipse(-6 - age * 14, -4 + age * 2, 4 + age * 5, 1.5 + age * 1.8, 0, 0, tau);
        ctx.stroke();
      }
    } else {
      // 固定翼双翼尖高空凝结尾迹（喷气机更凝练带微青光，螺旋桨机更轻盈纤细）
      const jet = m.airTrail === 'jet';
      const len = jet ? 28 : 19;
      for (const side of [-1, 1]) {
        const y0 = -15.5 + side * 6.2;
        const grad = ctx.createLinearGradient(-8, y0, -8 - len, y0 + side * 1.4);
        grad.addColorStop(0, jet ? 'rgba(224, 248, 255, 0.72)' : 'rgba(242, 248, 255, 0.44)');
        grad.addColorStop(1, 'rgba(224, 248, 255, 0)');
        ctx.globalAlpha = weight * (jet ? 0.85 : 0.62);
        ctx.strokeStyle = grad;
        ctx.lineWidth = jet ? 1.55 : 1.05;
        ctx.beginPath();
        ctx.moveTo(-8, y0);
        ctx.lineTo(-8 - len, y0 + side * 1.4);
        ctx.stroke();
      }
      if (jet) {
        // 中央尾喷加力凝结烟珠
        for (let i = 0; i < 5; i++) {
          const age = (m.travel * 0.06 + i * 0.2) % 1;
          ctx.globalAlpha = 0.34 * weight * (1 - age);
          ctx.fillStyle = i % 2 ? '#e8faff' : '#b8e8ff';
          ctx.beginPath();
          ctx.arc(-13 - age * 22, -15.2 + (i % 2 ? 0.4 : -0.4), 1.1 + age * 2.1, 0, tau);
          ctx.fill();
        }
      }
    }
    ctx.restore();
    return;
  }
  if (m.gliding) return;
  const { weight, phase } = m.front;
  if (m.kind === 'ship') {
    ctx.save();
    ctx.lineCap = 'round';
    // 中央推进螺旋桨/船尾翻涌白沫带
    for (let i = 0; i < 6; i++) {
      const age = (m.travel * 0.045 + i * 0.17) % 1;
      ctx.globalAlpha = 0.56 * weight * (1 - age);
      ctx.fillStyle = i % 2 ? '#e6fcff' : '#a8e4f5';
      ctx.beginPath();
      ctx.ellipse(-9 - age * 22, (i % 2 ? 0.6 : -0.6) * age * 2.5, 2.2 + age * 3.8, 0.9 + age * 1.4, 0, 0, tau);
      ctx.fill();
    }
    // 开尔文 V 字破浪尾流
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const x = -(6 + ((m.travel + 5.2 * i) % 26));
        ctx.globalAlpha = (0.76 * weight * (32 + x)) / 26;
        ctx.strokeStyle = i % 2 ? '#e8ffff' : '#baeef8';
        ctx.lineWidth = 1.45 - i * 0.12;
        ctx.beginPath();
        ctx.moveTo(x, side * (3.6 - x * 0.2));
        ctx.quadraticCurveTo(x - 3.2, side * (4.1 - x * 0.21), x - 5.6, side * (6.2 - x * 0.22));
        ctx.stroke();
      }
    }
    ctx.restore();
  } else if (m.kind === 'ride') {
    // 骑兵/狼骑高速驰骋：蹄后卷起多层扬尘与贴地速度疾风线，凸显力量感与冲刺速度感！
    ctx.save();
    ctx.fillStyle = '#d9b982';
    for (let i = 0; i < 7; i++) {
      const age = (phase / tau + i * 0.29) % 1;
      ctx.globalAlpha = weight * 0.52 * (1 - age);
      ctx.beginPath();
      ctx.arc(-8 - age * 16, (i % 2 ? 1.8 : -1.8) + (i % 3 - 1) * age * 2.8 - age * 2.2, 0.9 + age * 3.1, 0, tau);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255, 245, 220, 0.72)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const age = (phase / Math.PI + i * 0.34) % 1;
      const sx = -10 - age * 14;
      const sy = -4.5 + i * 3.2;
      ctx.globalAlpha = weight * 0.42 * (1 - age);
      ctx.lineWidth = 1.15 - age * 0.5;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - 6.5 - (1 - age) * 4.5, sy);
      ctx.stroke();
    }
    ctx.restore();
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
