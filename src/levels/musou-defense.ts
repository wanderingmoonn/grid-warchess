import type { DeployUnit, LevelDef, LevelDo } from '../core/level.ts';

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
  deploy: { A: DeployUnit[]; B: DeployUnit[] };
  /** 开局部署算第一波。 */
  waves: [Wave, ...Wave[]];
  /** 不指定就全歼；指定时只检查敌方，不限制己方的进化路线。 */
  target?: { unitType: string; label: string };
}

/** 三关共用一城守备、进化和胜负结算。只生成普通关卡数据，存档无需额外逻辑。 */
export function musouDefense(d: Defense): LevelDef {
  const { x, y, label } = d.city;
  const lastTurn = d.waves[d.waves.length - 1].at;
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
    seats: { count: 2, ai: ['B'], cityless: ['B'], noUpgrade: ['B'] },
    setup: { startEra: 1, firstSide: 'A', twoCities: false, fog: false, gold: { A: d.openingGold, B: 0 } },
    expansions: { require: ['pack-contemporary'] },
    musou: {},
    ...(d.units ? { units: d.units } : {}),
    deploy: d.deploy,
    events: d.waves.map((wave, i) => ({
      id: `musou-wave-${i + 2}`,
      when: { kind: 'turn', at: wave.at },
      do: [
        { kind: 'log', text: wave.text },
        { kind: 'spawn', owner: 'B', units: wave.units },
        ...(wave.effects ?? []),
      ],
    })),
    onlyGoals: true,
    goals: [
      { kind: 'takeCity', seat: 'B', target: 'A', label, group: 1 },
      { kind: 'assassinate', winner: 'B', loser: 'A', label: d.defenders, group: 2 },
      // 换手时先判胜负再刷兵。末波登场的下一手才允许全歼或斩首胜利。
      { kind: 'survive', seat: 'A', untilTurn: lastTurn + 1, group: 3 },
      { kind: 'assassinate', winner: 'A', loser: 'B', ...(d.target ?? { label: '来袭敌军' }), group: 3 },
    ],
  };
}

export function besieger(type: string, x: number, y: number): DeployUnit {
  return { type, x, y, aiProfile: 'core:siege-runner', aiAutonomy: 1 };
}

export function marcher(type: string, x: number, y: number): DeployUnit {
  return { type, x, y, aiProfile: 'core:marcher', aiAutonomy: 1 };
}
