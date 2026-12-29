import type { LevelDo, LevelEvent, LevelWhen } from '../core/level.ts';
import { besieger, marcher, musouDefense, recruitWave } from './musou-defense.ts';

const SHELL = 'musou_shell';
const BATTERY = 'musou_battery';
const CORE = 'musou_reactor';
const RUSH = 'steel-overlap';
const LINE = 'steel-line';
const AIR = 'steel-air';
const at = (round: number): LevelWhen => ({ kind: 'turn', clock: 'round', at: round });
const lost = (type: string): LevelWhen => ({ kind: 'unitDied', owner: 'B', type });

/** 击破前一层会提前放出下一层。到点直接放行，拖慢了会同时面对两层。 */
function release(id: string, prev: string, round: number, type: string, x: number, y: number, text: string): LevelEvent {
  return {
    id, when: { any: [lost(prev), at(round)] },
    do: [
      { kind: 'spawn', owner: 'B', units: [besieger(type, x, y)] },
      { kind: 'card', title: '装甲脱离', text, highlight: { kind: 'unitType', owner: 'B', type } },
    ],
  };
}

export const musouSteel = musouDefense({
  key: 'steel', version: 1, name: '钢铁回廊',
  brief: '第 7 轮重壳入场。击碎重壳，东侧炮架出动。拆掉炮架，西侧炉心加速冲城。最迟第 11、14 轮各放出一层。守住南城，扫清余敌。',
  rows: [
    'ff.h..h....h..h.ff',
    '.h...^......^...h.',
    '.....^......^.....',
    'f...^^......^^...f',
    '...h.^..hh..^.h...',
    '.....h......h.....',
    '..ff..........ff..',
    '....^^......^^....',
    '.h...^h....h^...h.',
    '.....^......^.....',
    '..h..h...f..h..h..',
    'f.................',
    '...f.h......h.f...',
    '....^^.h..h.^^....',
    '.h...^......^...h.',
    '.....h......h.....',
    '..h............h..',
    'f....h......h....f',
    '.f..............f.',
    '....f........f....',
    'f...hh......hh...f',
    'ff....h....h....ff',
  ],
  city: { x: 8, y: 18, label: '南站' },
  defenders: '截击队', openingGold: 290, goldPerKill: 50, clock: 'round',
  general: { expansions: { require: ['era-arms', 'pack-contemporary', 'armor-era7', 'armor-era8'] } },
  units: {
    [SHELL]: {
      id: SHELL, name: '重壳', short: '壳', artId: 'armor_tower', category: 'combat', era: 8,
      summonedOnly: true, cost: 280, move: 2, atk: 48, armor: 15, maxHp: 204, range: 2, vision: 7, footprint: 2,
    },
    [BATTERY]: {
      id: BATTERY, name: '炮架', short: '炮', artId: 'armor_forge', category: 'combat', era: 7,
      summonedOnly: true, cost: 240, move: 2, atk: 36, armor: 10, maxHp: 157, range: 5, vision: 7, splash: 1,
    },
    [CORE]: {
      id: CORE, name: '炉心', short: '炉', artId: 'armor_hawk', category: 'combat', era: 7,
      summonedOnly: true, cost: 190, move: 5, atk: 43, armor: 8, maxHp: 150, range: 2, vision: 6, burst: 2,
    },
  },
  deploy: {
    A: [
      { type: 'armoredcar', x: 7, y: 14 }, { type: 'mg', x: 10, y: 15 },
      { type: 'musou_fieldgun', x: 8, y: 16 }, { type: 'mod_flak', x: 9, y: 16 },
    ],
    B: [
      marcher('gp_lineinfantry', 7, 10), marcher('gp_lineinfantry', 10, 10), besieger('anc_chariot', 3, 9),
      besieger('anc_chariot', 14, 9), marcher('spearman', 8, 8), marcher('spearman', 9, 8),
    ],
  },
  challenges: [
    {
      id: 'steel-separate', title: '逐层拆解', hint: '限 10 / 13 轮',
      desc: '第 10 轮结束前击破重壳，第 13 轮结束前击破炮架。两层装甲不能同时作战。',
      check: { kind: 'avoidEvent', eventId: RUSH, progress: ['尚未重叠', '装甲重叠'] },
    },
    {
      id: 'steel-hold', title: '寸轨不让', desc: '任何敌人都不能停在第 16 行及以南的防区，空中单位也算。',
      check: { kind: 'avoidEvent', eventId: LINE, progress: ['防线完整', '已经越线'] },
    },
    {
      id: AIR, title: '掠顶机群', desc: '第 7、11 轮，两侧山脊各放飞一架无人机，直扑南站。', hint: '机群 +4',
    },
  ],
  extraEvents: [
    release('steel-battery', SHELL, 11, BATTERY, 14, 5, '东侧炮架已出动。注意拉开队形。'),
    release('steel-core', BATTERY, 14, CORE, 3, 4, '西侧炉心脱离，正高速冲向南站。'),
    {
      id: RUSH, when: { any: [
        { all: [at(11), { not: { kind: 'noUnits', owner: 'B', type: SHELL } }] },
        { all: [at(14), { not: { kind: 'noUnits', owner: 'B', type: BATTERY } }] },
      ] },
      do: [{ kind: 'log', text: '上一层仍未拆掉，两层装甲同时进攻。' }],
    },
    {
      id: LINE, when: { all: [
        { kind: 'challenge', id: 'steel-hold' }, { kind: 'enter', owner: 'B', zone: { x0: 0, y0: 15, x1: 17, y1: 21 } },
      ] },
      do: [{ kind: 'log', text: '敌军突破南站防线，寸轨不让失星。' }],
    },
  ],
  waves: [
    {
      at: 3, text: '第二波。前哨车从两侧包夹，步枪兵居中。',
      units: [besieger('armoredcar', 3, 5), besieger('armoredcar', 14, 5), marcher('rifleman', 8, 6),
        marcher('gp_grenadier', 9, 6), marcher('halberdier', 6, 7), marcher('halberdier', 11, 7)],
    },
    {
      at: 5, text: '第三波。装甲前锋来了，身后跟着机枪队。',
      units: [besieger('ind_landship', 8, 4), marcher('mg', 10, 4), besieger('gp_cuirassier', 2, 7),
        besieger('gp_cuirassier', 15, 7), marcher('musketeer', 7, 4), marcher('musketeer', 11, 5)],
    },
    {
      at: 7, text: '第四波。重壳正面突进。东侧炮架随时准备脱离。',
      units: [besieger(SHELL, 8, 2), marcher('rifleman', 6, 3), marcher('rifleman', 11, 3), marcher('mg', 7, 4)],
      effects: [droneSortie()],
    },
    {
      at: 9, text: '第五波。两支步兵分队绕山。',
      units: [besieger('gp_lineinfantry', 2, 6), besieger('gp_lineinfantry', 15, 6),
        marcher('mg', 3, 5), marcher('mg', 14, 5), marcher('armoredcar', 7, 3)],
    },
    {
      at: 11, text: '第六波。中路坦克为后续部队开道。',
      units: [besieger('tank', 8, 3), marcher('gp_grenadier', 7, 4), marcher('gp_grenadier', 10, 4),
        marcher('rifleman', 11, 3), besieger('anc_chariot', 14, 7)],
      effects: [droneSortie()],
    },
    recruitWave(14, '第七波。最后的徒步纵队涌入回廊。清掉剩余敌军。', [
      [2, 6], [3, 6], [4, 6], [7, 6], [8, 6], [9, 6], [10, 6], [13, 6], [14, 6], [15, 6],
    ]),
  ],
});

function droneSortie(): LevelDo {
  return {
    kind: 'branch', when: { kind: 'challenge', id: AIR },
    then: [{ kind: 'spawn', owner: 'B', units: [besieger('armor_drone', 3, 4), besieger('armor_drone', 14, 4)] }],
  };
}
