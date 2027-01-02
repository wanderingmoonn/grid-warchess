import type { DeployUnit, LevelDef, LevelDo, LevelEvent, LevelZone } from '../core/level.ts';
import type { LevelChallenge } from '../core/level-challenges.ts';
import type { MusouConfig } from '../core/musou/types.ts';
import { CONTEMPORARY_BASE_PACK, CONTEMPORARY_WAR } from '../core/contemporary-packs.ts';

const RECRUIT = 'musou_recruit';

interface Wave {
  at: number;
  text: string;
  units: DeployUnit[];
  /** 先落兵再演出，提示卡可以直接圈出这一波的目标。 */
  effects?: LevelDo[];
}

interface Defense extends Pick<LevelDef, 'version' | 'name' | 'brief' | 'units'> {
  key: string;
  rows: string[];
  city: { x: number; y: number; label: string };
  defenders: string;
  /** 守军的一次性开局金，之后靠击杀进化。 */
  openingGold: number;
  /** 固定赏金只用于高造价的机械化敌群。省略时按敌军造价结算。 */
  goldPerKill?: number;
  /** 指定通用树时使用本关的扩展与价格，不注入前三关的守城专属单位。 */
  general?: { expansions: NonNullable<LevelDef['expansions']>; costTable?: MusouConfig['costTable'] };
  deploy: { A: DeployUnit[]; B: DeployUnit[] };
  /** 开局部署算第一波。 */
  waves: [Wave, ...Wave[]];
  /** 按轮出兵时，即使玩家提前清场、敌方跳过行动，也不改变后续波次。 */
  clock?: 'round';
  challenges: [LevelChallenge, LevelChallenge, LevelChallenge];
  extraEvents?: LevelEvent[];
  /** 不指定就全歼；指定时只检查敌方，不限制己方的进化路线。 */
  target?: { unitType: string; label: string };
  /** 护送关要把指定单位保到末波并停在终点，沉没直接失败。 */
  escort?: { unitType: string; label: string; zone: LevelZone };
}

/** 共用一城守备、进化和胜负结算。只生成普通关卡数据，存档无需额外逻辑。 */
export function musouDefense(d: Defense): LevelDef {
  const { x, y, label } = d.city;
  const lastTurn = d.waves[d.waves.length - 1].at;
  const clock = d.clock ? { clock: d.clock } : {};
  return {
    id: `level:musou-${d.key}`,
    version: d.version,
    name: d.name,
    brief: d.brief,
    side: true,
    chapter: '无双',
    map: {
      id: `levelmap:musou-${d.key}`,
      name: d.name,
      source: 'builtin',
      w: d.rows[0].length,
      h: d.rows.length,
      rows: d.rows,
      citiesA: [{ x, y }],
      citiesB: [],
    },
    seats: { count: 2, ai: ['B'], noUpgrade: ['B'] },
    setup: { startEra: 1, firstSide: 'A', twoCities: false, fog: false, gold: { A: d.openingGold, B: 0 } },
    expansions: d.general?.expansions ?? { require: ['pack-contemporary', 'era-arms'] },
    musou: d.general ? {
      evolution: 'general-v1',
      ...(d.goldPerKill !== undefined ? { goldPerKill: d.goldPerKill } : {}),
      ...(d.general.costTable ? { costTable: d.general.costTable } : {}),
    } : {
      evolution: 'defense-v1',
      // 斥候首杀即可二选一。按守关可获得的赏金给高价专精兵定价。
      costTable: {
        'scout>med_horsearcher': 45,
        'longbow>gp_sharpshooter': 60,
        'med_horsearcher>gp_rocket': 55,
        'ind_howitzer>artillery': 125,
        'artillery>cnt_mlrs': 75,
        'ind_trenchraider>mod_paratrooper': 145,
        'mod_paratrooper>cnt_specops': 85,
        'mod_spg>cnt_sph': 70,
      },
    },
    units: {
      ...d.units,
      ...(d.general ? {} : defenseSpecialists()),
      [RECRUIT]: {
        id: RECRUIT, name: '新募民兵', artId: 'militia', short: '兵', category: 'combat', era: 1,
        summonedOnly: true, cost: 15, move: 3, atk: 4, armor: 0, maxHp: 10, range: 1, vision: 3,
      },
    },
    deploy: d.deploy,
    challenges: d.challenges,
    events: [
      ...d.waves.map((wave, i): LevelEvent => ({
        id: `musou-wave-${i + 2}`,
        when: { kind: 'turn', at: wave.at, ...clock },
        do: [
          { kind: 'log', text: wave.text },
          { kind: 'spawn', owner: 'B', units: wave.units },
          ...(wave.effects ?? []),
        ],
      })),
      ...(d.extraEvents ?? []),
    ],
    onlyGoals: true,
    goals: [
      { kind: 'takeCity', seat: 'B', target: 'A', label, group: 1 },
      { kind: 'keepTarget', seat: 'A', label: d.defenders, group: 2,
        ...(d.escort ? { unitType: d.escort.unitType } : {}) },
      // 换手时先判胜负再刷兵。末波登场的下一手（按轮则是下一轮）才允许胜利。
      { kind: 'survive', seat: 'A', untilTurn: lastTurn + 1, ...clock, group: 3 },
      d.escort
        ? { kind: 'escort', seat: 'A', ...d.escort, group: 3 }
        : { kind: 'killTarget', seat: 'A', ...(d.target ?? { label: '来袭敌军' }), group: 3 },
    ],
  };
}

/** 只给前三关的守城树强化兵种。 */
function defenseSpecialists(): NonNullable<LevelDef['units']> {
  return {
    cnt_specops: {
      ...CONTEMPORARY_WAR.find((u) => u.id === 'cnt_specops')!,
      atk: 58, burst: 2, range: 7,
    },
    cnt_atgm: {
      ...CONTEMPORARY_WAR.find((u) => u.id === 'cnt_atgm')!,
      range: 9, vision: 9, splash: 1, splashLine: true,
    },
    ct_infantry: {
      ...CONTEMPORARY_BASE_PACK.units!.find((u) => u.id === 'ct_infantry')!,
      armor: 10, maxHp: 88, move: 3,
    },
    musou_raider: {
      id: 'musou_raider', name: '突击装甲车', artId: 'armoredcar', short: '突', category: 'combat', era: 5,
      summonedOnly: true, cost: 350, move: 5, atk: 27, armor: 7, maxHp: 59, range: 4, vision: 5, burst: 2,
    },
    musou_recon: {
      id: 'musou_recon', name: '高速侦察车', artId: 'ct_recon', short: '侦', category: 'combat', era: 6,
      summonedOnly: true, cost: 425, move: 6, atk: 40, armor: 10, maxHp: 82, range: 4, vision: 6, burst: 3,
    },
    musou_gatling: {
      id: 'musou_gatling', name: '速射机枪组', artId: 'hmg', short: '速', category: 'combat', era: 6,
      summonedOnly: true, cost: 350, move: 2, atk: 35, armor: 8, maxHp: 70, range: 5, vision: 5, burst: 4,
    },
  };
}

/** 新募民兵按关卡时间表出场。和其他波次共用刷兵、攻击和结算逻辑。 */
export function recruitWave(at: number, text: string, slots: [number, number][]): Wave {
  return { at, text, units: slots.map(([x, y]) => marcher(RECRUIT, x, y)) };
}

export function besieger(type: string, x: number, y: number): DeployUnit {
  return { type, x, y, aiProfile: 'core:siege-runner', aiAutonomy: 1 };
}

/** 窄道攻城：仍优先朝城推进，但被守军堵死时会攻击挡路单位而非原地罚站。 */
export function siegeChaser(type: string, x: number, y: number): DeployUnit {
  return { type, x, y, aiProfile: 'core:siege-chaser', aiAutonomy: 1 };
}

export function marcher(type: string, x: number, y: number): DeployUnit {
  return { type, x, y, aiProfile: 'core:marcher', aiAutonomy: 1 };
}
