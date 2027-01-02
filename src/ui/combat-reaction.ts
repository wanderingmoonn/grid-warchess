// 受击只读取已经结算的伤害。保留原画笔的色板、装备和阵营，地圈与血条不随身体倾斜。
import { baseUnitType } from '../core/unit-variant.ts';
import { extraHpOf } from '../core/armor.ts';
import type { Unit } from '../core/types.ts';
import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import { travelKind, type Travel } from './march.ts';
import type { CombatPose } from './combat-art.ts';
import type { LimbPose } from './combat-joints.ts';

const works = new Set([
  'tower',
  'mill',
  'camp',
  'anc_watchtower',
  'anc_palisade',
  'anc_rammed_wall',
  'keep',
  'watermill',
  'camp2',
  'med_donjon',
  'med_wall',
  'battery',
  'factory',
  'camp3',
  'gp_bastion',
  'gp_chevaux',
  'gp_earthwork',
  'fortress',
  'arsenal',
  'camp4',
  'ind_steelworks',
  'ind_pillbox',
  'ind_wire',
  'ind_concrete',
  'bunker',
  'industrialpark',
  'camp5',
  'mod_mgbunker',
  'mod_concretewall',
  'mod_dragonsteeth',
  'ct_pillbox',
  'ct_industrial',
  'camp6',
  'cnt_armorwall',
  'cnt_bunker',
  'cnt_hq',
  'goblin-warcamp',
  'earth-wall',
  'dragon-egg',
  'nv-dock',
  'nv-shipyard',
  'nv_oil_platform',
  'nv-naval-yard',
  // 太空时代（space-age）全部 23 座发射井、空间站模块与月球设施
  'rocket_silo',
  'rocket_silo_light',
  'rocket_silo_heavy',
  'rocket_silo_advanced',
  'missile_silo',
  'station-solar',
  'station-life-support',
  'station-thruster',
  'station-remote',
  'station-lab-gravity',
  'station-lab-material',
  'station-comm',
  'station-core',
  'station-cannon',
  'station-hatch',
  'station-armor',
  'moon_settlement',
  'moon_helium3',
  'moon_titanium',
  'moon_monument',
  'moon_mass_driver',
  'landing-pad',
  'cargo-pod',
  // 修真扩展（cultivation）全部 18 座宗门建筑、灵田矿台、阵法与灵身/魂灯/众妙之门
  'cultivation-spirit-field',
  'cultivation-spirit-mine',
  'cultivation-spirit-tower',
  'cultivation-sect',
  'cultivation-scripture-pavilion',
  'cultivation-silent-pavilion',
  'cultivation-alchemy-furnace',
  'cultivation-spirit-spring',
  'cultivation-forge-1',
  'cultivation-forge-2',
  'cultivation-forge-3',
  'cultivation-kill-formation',
  'cultivation-seal-formation',
  'cultivation-guard-formation',
  'cultivation-teleport-formation',
  'cultivation-ling-shen',
  'cultivation-miao-men',
  'cultivation-hun-deng',
  // 城郭与物料（city-works）建筑（2027-01-01 F 步：粮仓/砖窑/水泥厂/建材基地已删，只剩采矿场）
  'quarry',
  // 收容（containment）固定结构/静止单位
  'reality-anchor',
  'death-gate-door',
  'death-gate-spawn',
  'chicken-egg',
  // 时代 7/8 装甲与聚变时代建筑（5 座）
  'armor_dock',
  'armor_coal',
  'armor_fusion',
  'armor_yard',
  'armor_cmd',
  // 黑暗动乱（dark-turmoil）4 座建筑与残躯
  'slumber-site',
  'black-cocoon',
  'funerary-urn',
  'imperial-stele',
  'puppet-wreck',
  // 诸神之门（gate-of-the-gods）6 座神圣建筑
  'gate-statue',
  'gate-temple',
  'gate-invoke',
  'gate-send',
  'gate-treasury',
  'gate-ascend',
]);
export const isEarlyStructure = (type: string) => works.has(type);

type Body = Travel | 'structure';
export interface Injury {
  kind: Body;
  fatal: boolean;
  power: number;
  start: number;
  duration: number;
}
export interface Reaction extends Injury {
  t: number;
  direction: number;
}

export function injury(
  old: Unit | undefined,
  current: Unit | undefined,
  defeated: boolean,
  start: number,
  pace: number,
): Injury | undefined {
  if (!old) return;
  const type = baseUnitType(old.type);
  const kind = type === 'statue' ? 'structure' : travelKind(type) ?? (works.has(type) ? 'structure' : undefined);
  if (!kind) return;
  // 失去视野、转化、换阵营都不是阵亡。只有规则确认阵亡时才允许重画已移除的棋子。
  if (current ? current.type !== old.type || current.owner !== old.owner : !defeated) return;
  const fatal = !current;
  const loss = old.hp + extraHpOf(old) - (current?.hp ?? 0) - (current ? extraHpOf(current) : 0);
  if (!fatal && loss <= 0) return;
  const power = fatal ? 1 : Math.min(1, 0.46 + loss / 30);
  const length = fatal ? (kind === 'ship' ? 1.72 : kind === 'structure' ? 1.53 : 1.42) : 0.84;
  return { kind, fatal, power, start, duration: length * Math.min(485, pace) };
}
export function reactionAt(hit: Injury | undefined, elapsed: number, direction: number): Reaction | undefined {
  if (!hit || elapsed < hit.start) return;
  const t = (elapsed - hit.start) / hit.duration;
  if (t >= 1 && !hit.fatal) return;
  return { ...hit, t: Math.min(1, t), direction };
}

type Brush = (ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts) => void;
function smooth(a: number, b: number, t: number) {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
}
function fall(t: number) {
  // 加速触地，再有一次小幅回弹。
  const p = Math.max(0, Math.min(1, (t - 0.16) / 0.43));
  return p * p * (1.7 - 0.7 * p) - 0.071 * Math.sin(Math.PI * smooth(0.59, 0.77, t));
}
function flinch(t: number) {
  return smooth(0, 0.19, t) * (1 - smooth(0.19, 0.8, t)) - 0.13 * Math.sin(Math.PI * smooth(0.56, 1, t));
}

// 每一排绕自己的脚点倒下。后排比前排慢半拍，武器随手臂和肩膀落地。
export function reactRank(c: CanvasRenderingContext2D, o: AngledUnitPaintOpts, back: boolean) {
  const r = o.reaction;
  if (!r || r.kind !== 'foot') return;
  const t = r.t - (back ? 0.083 : 0);
  const d = r.direction * o.facing;
  c.translate(back ? -1.5 * fall(t) * Number(r.fatal) : 0, 0);
  c.rotate(
    d * (r.fatal ? (back ? 0.19 : -0.05) * fall(t) + 0.18 * (fall(t) - fall(r.t)) : 0.065 * flinch(t) * r.power),
  );
}

function stagger(o: AngledUnitPaintOpts, r: Reaction, recoil: number, down: number, fold: number) {
  const dir = o.facing * r.direction;
  const kick = dir * (recoil * 2.6 + down * 2);
  const pose: CombatPose = { ...o.pose };
  const limb = (prev?: LimbPose, back = false): LimbPose => {
    const lean = (prev?.lean ?? 0) + dir * (back ? 0.11 : 0.17) * recoil - dir * 0.18 * fold;
    return {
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
      ...prev,
      lean,
    };
  };
  const original = pose.joints;
  const travel = (original?.travel ?? 0) + kick;
  const pulse = Math.min(1, Math.abs(recoil) + fold);
  pose.joints = {
    collapse: r.kind === 'ride' ? down : 0,
    front: limb(original?.front),
    back: limb(original?.back, true),
    pulse,
    stride: r.t * 0.63,
    swing: dir * recoil,
    travel,
    wave: recoil,
  };
  if (o.typeId === 'knight') {
    const feet = [-7.2, -5.6, 4.8, 6.4].map((hip, i) => {
      const lift = (i >= 2 ? 4.5 : 1.2) * pulse * (1 - down) + down * 5.5;
      return { x: hip + (i < 2 ? -2 : 1.4) * pulse, y: (i % 2 ? 0.65 : -0.3) - lift, lift };
    });
    pose.horse = { feet, run: pulse, bob: -1.2 * recoil, pitch: -0.18 * recoil + 0.08 * down };
    pose.turn = (pose.turn ?? 0) + 0.61 * down;
  }
  if (r.kind === 'structure' || r.kind === 'ship') return o;
  if (r.kind !== 'foot') return { ...o, pose };
  const front = { weight: pulse, phase: dir * 2.35, fold },
    back = { weight: pulse, phase: dir * 3.5, fold };
  const march = { front, back, bob: 0, tilt: 0, travel };
  return { ...o, pose, march };
}

const motorized = new Set([
  'tank',
  'crew',
  'mod_heavytank',
  'mod_spg',
  'mod_supply',
  'minelayer-truck',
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
  'clockwork-golem',
  'nv_frigate',
  'nv_monitor',
  'nv_cruiser',
  'nv_heavy_cruiser',
  'nv_light_cruiser',
  'nv_fleet_carrier',
  'nv_battlecruiser',
  'nv_battleship',
  'nv_light_carrier',
  'nv_aviation_battleship',
  'nv_carrier',
  'nv_large_cruiser',
  'nv_aegis',
  'nv_amphib',
  'nv_lcs',
  // 空军扩展（air）全 18 个航空单位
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
  // 太空时代（space-age）导弹与重装甲部队
  'missile-cluster',
  'missile-cruise',
  'missile-ballistic',
  'missile-intercept',
  'orbital_guard',
  // 时代 7/8 装甲与聚变时代全机动机甲、勤务车与无人机（金属弹片火花 + 燃毁残骸黑烟）
  'armor_hawk',
  'armor_anvil',
  'armor_forge',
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
]);
// 车辆中弹会溅出钢片。车身失去动力后冒烟沉降，履带不随步兵一起翻倒。
function wreck(c: CanvasRenderingContext2D, t: number) {
  c.save();
  const opacity = c.globalAlpha;
  for (let i = 0; i < 9; i++) {
    const p = (t - 0.11 - 0.054 * i) / 0.43;
    if (p <= 0 || p >= 1) continue;
    const x = 4 * Math.sin(i * 2.3) + p * 5,
      y = -6 - 19 * p;
    c.globalAlpha = opacity * Math.sin(Math.PI * p) * 0.8;
    c.fillStyle = p < 0.21 ? '#ffbe4c' : p < 0.36 ? '#c8612c' : i % 2 ? '#55544d' : '#393934';
    c.beginPath();
    c.arc(x, y, 1.8 + 3.8 * p, 0, 2 * Math.PI);
    c.fill();
  }
  c.restore();
}
function debris(c: CanvasRenderingContext2D, r: Reaction, steel: boolean) {
  const water = r.kind === 'ship',
    masonry = r.kind === 'structure',
    cart = r.kind === 'cart';
  const breakUp = r.fatal && (cart || masonry);
  const count = breakUp ? 16 : water ? 13 : 8;
  for (let i = 0; i < count; i++) {
    const h = ((i * 37) % 19) / 19;
    const u = (r.t - (r.fatal ? (water ? 0.24 : breakUp ? 0.32 : 0.49) : 0) - 0.12 * h) / (r.fatal ? 0.48 : 0.63);
    if (u <= 0 || u >= 1) continue;
    const sign = i % 2 ? 1 : -1;
    const x = sign * (2 + (7 + 11 * h) * u);
    const y = 1 - (water ? 42 : breakUp ? 28 : 8) * (1 + h) * u * (1 - u);
    c.save();
    c.translate(x, y);
    c.globalAlpha *= Math.sin(Math.PI * u) * (water ? 0.96 : breakUp ? 0.95 : 0.46);
    if (breakUp && i % 3 !== 0) {
      c.rotate((u + h) * 7);
      c.fillStyle = steel
        ? ['#3f4849', '#a2a6a2'][i % 2]
        : masonry
          ? ['#7f7166', '#b0997c'][i % 2]
          : ['#653c26', '#af7338'][i % 2];
      c.fillRect(-1, -0.7, 1.7 + 1.8 * h, masonry ? 1.9 : 0.85);
    } else {
      c.fillStyle = water ? (i % 2 ? '#e5ffff' : '#85cbd5') : i % 2 ? '#bc9363' : '#e6c590';
      c.beginPath();
      c.ellipse(0, 0, water ? 0.68 : 1.2 + u * 2.3, water ? 1.4 : 1 + u, -sign * 0.53, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }
  if (water) {
    c.save();
    c.strokeStyle = '#d4f5f6';
    c.lineWidth = 1.1;
    c.globalAlpha *= Math.sin(Math.PI * r.t);
    c.beginPath();
    c.ellipse(0, 1, 10 + r.t * 8, 2 + r.t * 3, 0, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }
}
function spark(c: CanvasRenderingContext2D, r: Reaction) {
  const t = r.t * (r.fatal ? 3.3 : 2);
  if (t >= 1) return;
  c.save();
  c.translate(-r.direction * 4, r.kind === 'ship' ? -6 : -11);
  c.lineCap = 'round';
  c.globalAlpha *= 1 - t;
  for (let i = 0; i < 7; i++) {
    c.rotate((2 * Math.PI) / 7);
    const x = 1.5 + t * (6 + (i % 3));
    c.strokeStyle = i % 2 ? '#ffca67' : '#fff6cd';
    c.lineWidth = 1.6 - t;
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x + 4 * (1 - t), 0);
    c.stroke();
  }
  c.restore();
}

// 同步画身体时，由脚点层单独投影。避免原画内的椭圆阴影跟着身体转到空中。
const lifted = new WeakSet<CanvasRenderingContext2D>();
export function hasGroundProjection(c: CanvasRenderingContext2D) {
  return lifted.has(c);
}

export function paintReaction(c: CanvasRenderingContext2D, pal: TeamClothPalette, o: AngledUnitPaintOpts, draw: Brush) {
  const r = o.reaction;
  if (!r) return draw(c, pal, o);
  const { t, kind, fatal, direction: d } = r;
  const steel = motorized.has(o.typeId);
  if (t >= 1) return;
  const recoil = r.power * flinch(fatal ? t * 1.95 : t);
  const down = fatal ? fall(t) : 0;
  const fold = fatal ? smooth(0.1, 0.37, t) * (1 - 0.62 * down) : 0;
  const alpha = fatal ? 1 - smooth(0.72, 1, t) : 1;
  c.save();
  c.globalAlpha *= alpha;
  if (kind === 'ship') {
    // 沉到水线以下的船体不可见，水花仍画在水面上（加宽裁切框兼容 2×2 航母）。
    if (fatal) {
      c.beginPath();
      c.rect(-64, -72, 128, 78);
      c.clip();
    }
    c.translate(d * 2.1 * recoil, (fatal ? 39 * smooth(0.19, 0.96, t) : 0) + 1.4 * recoil);
    c.rotate(d * (0.15 * recoil + 0.59 * down));
    draw(c, pal, o);
  } else if (kind === 'structure') {
    c.translate(d * 1.5 * recoil * Math.cos(t * 26), 0);
    if (fatal && t > 0.17) {
      // 墙体从受力点裂开，两侧分别下坠，在地表截断（兼容 2×2 太空发射井/月球定居点）。
      c.beginPath();
      c.rect(-56, -68, 112, 86);
      c.clip();
      for (const side of [-1, 1]) {
        const split = smooth(0.17, 0.81, t - (side === d ? 0.07 : 0));
        c.save();
        c.translate(side * split * 3.8, 41 * split * split);
        c.rotate(side * 0.34 * split);
        c.beginPath();
        c.moveTo(0, 16);
        c.lineTo(-1, -6);
        c.lineTo(2, -11);
        c.lineTo(-2, -17);
        c.lineTo(1, -25);
        c.lineTo(0, -68);
        c.lineTo(side * 58, -68);
        c.lineTo(side * 58, 16);
        c.closePath();
        c.clip();
        draw(c, pal, o);
        c.restore();
      }
    } else draw(c, pal, o);
  } else if (o.typeId.startsWith('af_') || o.typeId.startsWith('missile-')) {
    // 空中单位中弹摇晃，击落时带火光黑烟螺旋俯冲坠毁（跳过地表固定椭圆影）
    const dive = fatal ? smooth(0.08, 0.94, t) : 0;
    const flutter = fatal ? Math.sin(t * 28) * (1 - dive * 0.5) * 0.14 : 0;
    const isBalloon = o.typeId === 'af_balloon';
    c.translate(
      d * (2.6 * recoil + (isBalloon ? 2.5 : 8.5) * dive),
      (isBalloon ? 14 : 26) * dive * dive - 1.2 * recoil,
    );
    c.rotate(d * (0.14 * recoil + (isBalloon ? 0.34 : 0.72) * dive) + flutter);
    draw(c, pal, o);
  } else {
    const foot = kind === 'foot',
      beast = kind === 'elephant',
      cart = kind === 'cart';
    const tilt = foot ? 1.32 : steel ? 0.19 : cart ? 0.45 : beast ? 0.6 : 0.055;
    const push = foot ? 2.9 : beast ? 1.3 : 2.2;
    const slide = foot ? 3 : beast ? 2 : 4.2;
    const drop = foot ? -1.5 : beast ? 2 : steel ? 1.3 : cart ? -1 : 5.4;
    c.fillStyle = 'rgba(29, 23, 17, .29)';
    c.beginPath();
    c.ellipse(
      d * (push * recoil + (foot ? 10 : 7) * down),
      1,
      (foot ? 6 : 10) + down * 3,
      foot ? 2.3 : 3.5,
      0.09,
      0,
      Math.PI * 2,
    );
    c.fill();
    c.translate(
      d * (push * recoil + slide * down),
      fold * (foot ? 3.4 : kind === 'ride' ? -1.5 : 2.1) + drop * down - 1.12 * recoil,
    );
    c.rotate(d * ((cart ? 0.08 : 0.145) * recoil + tilt * down));
    lifted.add(c);
    try {
      draw(c, pal, stagger(o, r, recoil, down, fold));
    } finally {
      lifted.delete(c);
    }
  }
  c.restore();
  if (steel && fatal) wreck(c, t);
  debris(c, r, steel);
  spark(c, r);
}
