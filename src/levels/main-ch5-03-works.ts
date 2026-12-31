/** 5-3　西段分兵断电或抢攻桥头；东段运河错开两座桥，选择渡口后会遇到东城预备队。 */
import { eraDef } from '../core/config.ts';
import type { LevelDef } from '../core/level.ts';
import { WORKS_OBJECTIVE } from '../core/level-objective.ts';
import { at, built, guard, place } from './main-ch5-common.ts';

const startEra = 5;

export const mainCh5Works: LevelDef = {
  id: 'level:main-ch5-works',
  version: 2,
  name: '停产令',
  brief: WORKS_OBJECTIVE,
  map: {
    id: 'levelmap:main-ch5-works',
    name: '停产令',
    source: 'builtin',
    w: 39, h: 16,
    rows: [
      'fff..^^h.f.f..^...h...f...h~~~~.f..hf^^',
      '..h..^....h^^fhh..f....f..hf.~~...f.f.^',
      'f.....ff..h....h.ff...hh.h...~~~......h',
      '.hf..f.................^....~~....h....',
      '.f..f..hh...........~~f^....==.........',
      '~......~.~~h..f.f....f~~....~~~...f...f',
      '~~.....~~~~~~~.~~.....~....f.~~~~.....h',
      '~......==========...........~~~~~......',
      '~......~~~~~~~~~~.........f.~~~........',
      '.~f....~~.~~f~~~.....~f~....~~........f',
      '....ff.^..~.~.h.....f.......==.........',
      'h.....^.h...~h...h....^f..f.~~..ff...h.',
      '.hf...h..f........h....^..h..~~....fh..',
      '...f.h..f......f.^..ff.....h.~~~.hf...^',
      '^f....f..^^.....f^^h..h.f.^..~~.h.^..^^',
      '^^....f...^........f..f.^^..~~~~.^^..^.',
    ],
    citiesA: [at('D8')],
    citiesB: [at('T8'), at('AJ8')],
  },
  seats: { count: 2, ai: ['B'], noUpgrade: ['B'] },
  setup: { startEra, firstSide: 'A', fog: false, gold: { A: 650, B: 30 } },
  banUnits: ['artillery'],
  units: {
    switch_room: {
      id: 'switch_room', artId: 'industrialpark', name: '配电房', short: '电',
      category: 'building', era: 5, cost: 0, summonedOnly: true,
      move: 0, atk: 0, armor: 6, maxHp: 64, range: 1, vision: 3,
    },
  },
  deploy: {
    A: [
      place('tank', 'G8'), place('artillery', 'F9'), place('armoredcar', 'G4'),
      place('commando', 'G5'), place('commando', 'H13'),
      place('rifleman', 'F8'), place('hmg', 'F13'), place('agribusiness', 'D10'),
    ],
    B: [
      built('switch_room', 'Q4'), built('switch_room', 'Q13'),
      guard('mg', 'O4', 2, { patrolTo: 'M4', post: 'Q4', counterTo: 'L4' }),
      guard('rifleman', 'O13', 2, { patrolTo: 'M13', post: 'Q13', counterTo: 'L13' }),
      place('tank', 'Q8', 'siege-chaser'),
      guard('mg', 'S9', 2, { patrolTo: 'P8', post: 'Q13', counterTo: 'N8' }),
      guard('artillery', 'V8', 2, { patrolTo: 'S8' }),
      guard('halberdier', 'S5', 3, { patrolTo: 'Q5', post: 'Q4', counterTo: 'N4' }),
      guard('rifleman', 'AA6', 2, { patrolTo: 'X5' }),
      guard('mg', 'AB11', 2, { patrolTo: 'X11' }),
      guard('mortar', 'AH11', 2, { patrolTo: 'AG11' }),
    ],
  },
  goals: [{ kind: 'takeCity', seat: 'A', target: 'B', which: 'all', label: '桥头城与东城' }],
  challenges: [
    {
      id: 'no-tank', title: '坦克封存',
      desc: '我方撤走开局坦克，并停造坦克。', hint: '我方无坦克',
      modifier: { removePlayerUnits: [{ type: 'tank' }], banUnits: ['tank'] },
    },
    {
      id: 'cut-power', title: '拉闸再攻',
      desc: '两城受损前摧毁 Q4、Q13 两座配电房。', hint: '断电前勿伤两城',
      check: { kind: 'avoidEvent', eventId: 'live-wall', progress: ['顺序正常', '城墙先受损'] },
    },
    {
      id: 'vanguard', title: '突击队领功',
      desc: '突击队至少击杀 1 个目标，击杀数居我方各兵种首位（可并列）。', hint: '突击队击杀居首',
      check: { kind: 'topKillerType', type: 'commando' },
    },
  ],
  events: [
    {
      id: 'salvage', repeat: true, when: { kind: 'unitDied', owner: 'B', type: 'switch_room' },
      do: [
        { kind: 'gold', seat: 'A', amount: 180 },
        { kind: 'log', text: '配电房军费 +180 金。' },
      ],
    },
    {
      id: 'live-wall',
      when: { all: [
        { kind: 'challenge', id: 'cut-power' },
        { kind: 'cityHp', seat: 'B', op: '<', value: eraDef(startEra).cityMaxHp },
        { not: { kind: 'noUnits', owner: 'B', type: 'switch_room' } },
      ] },
      do: [{ kind: 'log', text: '城墙已经受损，还有配电房在运转。' }],
    },
    {
      id: 'unplugged', when: { kind: 'noUnits', owner: 'B', type: 'switch_room' },
      do: [
        { kind: 'log', text: '两座配电房已停机，援军抵达桥头。' },
        { kind: 'spawn', owner: 'A', units: [place('armoredcar', 'P8'), place('commando', 'R9')] },
      ],
    },
    {
      id: 'canal', when: { kind: 'enter', owner: 'A', zone: { x0: 23, y0: 0, x1: 38, y1: 15 } },
      do: [
        { kind: 'log', text: '运河对岸的预备队正向两座桥集结。' },
        { kind: 'spawn', owner: 'B', units: [
          place('armoredcar', 'AI5', 'chaser'), place('rifleman', 'AJ11', 'chaser'),
        ] },
      ],
    },
  ],
};
